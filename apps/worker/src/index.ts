import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import dotenv from 'dotenv';
import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import pino from 'pino';
import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { prisma } from '@sonora/database';
import { transcodeAudioFile } from './transcoder.js';

const MONOREPO_ROOT = path.resolve(import.meta.dirname, '../../..');
const rootEnvPath = path.join(MONOREPO_ROOT, '.env');
if (fsSync.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}
dotenv.config();

const logger = pino({ name: 'sonora-worker' });

interface AudioTranscodeJobData {
  uploadJobId: string;
  trackId: string;
  originalKey: string;
}

const driver = process.env.STORAGE_DRIVER === 's3' ? 's3' : 'local';
const rawLocalDir = process.env.STORAGE_LOCAL_DIR || './storage';
const localRoot = path.isAbsolute(rawLocalDir)
  ? rawLocalDir
  : path.resolve(MONOREPO_ROOT, rawLocalDir);
const bucket = process.env.S3_BUCKET || 'sonora-media';

const s3Client =
  driver === 's3'
    ? new S3Client({
        region: process.env.S3_REGION || 'us-east-1',
        endpoint: process.env.S3_ENDPOINT || 'http://localhost:9000',
        forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY_ID || 'minioadmin',
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || 'minioadmin',
        },
      })
    : null;

async function readOriginalToTemp(originalKey: string, trackId: string): Promise<string> {
  const tempFile = path.join(os.tmpdir(), `src-${trackId}-${Date.now()}${path.extname(originalKey) || '.wav'}`);
  if (driver === 's3' && s3Client) {
    const res = await s3Client.send(new GetObjectCommand({ Bucket: bucket, Key: originalKey }));
    const bytes = await res.Body?.transformToByteArray();
    await fs.writeFile(tempFile, Buffer.from(bytes ?? []));
    return tempFile;
  }

  const fullPath = path.resolve(localRoot, originalKey);
  await fs.copyFile(fullPath, tempFile);
  return tempFile;
}

async function storeFile(storageKey: string, localPath: string, contentType: string): Promise<void> {
  const buf = await fs.readFile(localPath);
  if (driver === 's3' && s3Client) {
    await s3Client.send(
      new PutObjectCommand({ Bucket: bucket, Key: storageKey, Body: buf, ContentType: contentType })
    );
    return;
  }
  const dest = path.resolve(localRoot, storageKey);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.writeFile(dest, buf);
}

async function main() {
  const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
  const connection = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    retryStrategy: (times: number) => Math.min(times * 2000, 30000),
  });
  connection.on('error', (err: Error) => {
    logger.warn({ err: err.message }, 'Redis not reachable; waiting to reconnect for BullMQ worker');
  });

  const worker = new Worker<AudioTranscodeJobData>(
    'audio-transcode',
    async (job) => {
      const { uploadJobId, trackId, originalKey } = job.data;
      logger.info({ uploadJobId, trackId }, 'Starting audio transcode job');

      await prisma.uploadJob.update({
        where: { id: uploadJobId },
        data: { status: 'PROCESSING', progress: 15, attempts: { increment: 1 } },
      });

      const tempInput = await readOriginalToTemp(originalKey, trackId);
      let workDir = '';

      try {
        const result = await transcodeAudioFile(tempInput, trackId, async (pct) => {
          await prisma.uploadJob.update({ where: { id: uploadJobId }, data: { progress: pct } });
        });
        workDir = result.workDir;

        for (const asset of result.assets) {
          await storeFile(asset.storageKey, asset.localPath, 'audio/mpeg');
          await prisma.trackRendition.upsert({
            where: {
              trackId_quality_format: {
                trackId,
                quality: asset.quality,
                format: asset.format,
              },
            },
            create: {
              trackId,
              quality: asset.quality,
              format: asset.format,
              bitrate: asset.bitrate,
              storageKey: asset.storageKey,
              sizeBytes: asset.sizeBytes,
            },
            update: {
              bitrate: asset.bitrate,
              storageKey: asset.storageKey,
              sizeBytes: asset.sizeBytes,
            },
          });
        }

        for (const seg of result.hlsSegments) {
          const mime = seg.storageKey.endsWith('.m3u8')
            ? 'application/vnd.apple.mpegurl'
            : 'video/mp2t';
          await storeFile(seg.storageKey, seg.localPath, mime);
        }

        await prisma.track.update({
          where: { id: trackId },
          data: {
            audioKey: result.assets[0]?.storageKey ?? originalKey,
            hlsManifestKey: result.hlsManifestKey,
          },
        });

        await prisma.uploadJob.update({
          where: { id: uploadJobId },
          data: { status: 'COMPLETED', progress: 100 },
        });
        logger.info({ uploadJobId, trackId }, 'Audio transcode job completed');
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.error({ uploadJobId, err: message }, 'Transcode failed');
        await prisma.uploadJob.update({
          where: { id: uploadJobId },
          data: { status: 'FAILED', errorMsg: message },
        });
        throw err;
      } finally {
        await fs.unlink(tempInput).catch(() => undefined);
        if (workDir) {
          await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
        }
      }
    },
    { connection, concurrency: 2 }
  );

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err: err.message }, 'BullMQ worker job failed');
  });

  logger.info('Sonora FFmpeg audio worker listening on queue audio-transcode');
}

void main();
