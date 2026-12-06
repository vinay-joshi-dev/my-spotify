import { Injectable, Logger } from '@nestjs/common';
import fs from 'node:fs/promises';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { AudioQuality } from '@sonora/shared';

export interface StreamTokenPayload {
  trackId: string;
  userId: string | null;
  quality: AudioQuality;
  key: string;
  exp: number;
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly driver: 'local' | 's3';
  private readonly localRoot: string;
  private readonly s3Client: S3Client | null;
  private readonly bucket: string;
  private readonly signingSecret: string;
  private readonly cdnBaseUrl: string;

  constructor() {
    this.driver = process.env.STORAGE_DRIVER === 's3' ? 's3' : 'local';
    const monorepoRoot = path.resolve(import.meta.dirname, '../../../..');
    const rawLocalDir = process.env.STORAGE_LOCAL_DIR || './storage';
    this.localRoot = path.isAbsolute(rawLocalDir)
      ? rawLocalDir
      : path.resolve(monorepoRoot, rawLocalDir);
    this.bucket = process.env.S3_BUCKET || 'sonora-media';
    this.signingSecret =
      process.env.STREAM_SIGNING_SECRET || 'sonora-stream-hmac-secret-change-in-prod-32chars';
    this.cdnBaseUrl = process.env.CDN_BASE_URL || '';

    if (this.driver === 's3') {
      this.s3Client = new S3Client({
        region: process.env.S3_REGION || 'us-east-1',
        endpoint: process.env.S3_ENDPOINT || 'http://localhost:9000',
        forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY_ID || 'minioadmin',
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || 'minioadmin',
        },
      });
    } else {
      this.s3Client = null;
      void fs.mkdir(this.localRoot, { recursive: true }).catch((err) => {
        this.logger.warn(`Failed creating local storage root: ${String(err)}`);
      });
    }
  }

  private resolveLocalPath(key: string): string {
    const normalized = key.replace(/^\/+/, '').replace(/\.\./g, '');
    const full = path.resolve(this.localRoot, normalized);
    if (!full.startsWith(this.localRoot)) {
      throw new Error('Invalid storage key');
    }
    return full;
  }

  async putObject(key: string, body: Buffer, contentType: string): Promise<void> {
    if (this.driver === 's3' && this.s3Client) {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
        })
      );
      return;
    }

    const fullPath = this.resolveLocalPath(key);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, body);
  }

  async deleteObject(key: string): Promise<void> {
    if (this.driver === 's3' && this.s3Client) {
      await this.s3Client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
      return;
    }
    const fullPath = this.resolveLocalPath(key);
    if (existsSync(fullPath)) {
      await fs.unlink(fullPath);
    }
  }

  async statObject(key: string): Promise<{ size: number } | null> {
    if (this.driver === 's3' && this.s3Client) {
      try {
        const res = await this.s3Client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
        return { size: res.ContentLength ?? 0 };
      } catch {
        return null;
      }
    }
    const fullPath = this.resolveLocalPath(key);
    if (!existsSync(fullPath)) return null;
    const stats = statSync(fullPath);
    return { size: stats.size };
  }

  async getObjectStream(
    key: string,
    range?: { start: number; end: number }
  ): Promise<NodeJS.ReadableStream> {
    if (this.driver === 's3' && this.s3Client) {
      const cmd = new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Range: range ? `bytes=${range.start}-${range.end}` : undefined,
      });
      const res = await this.s3Client.send(cmd);
      if (res.Body instanceof Readable) {
        return res.Body;
      }
      const bytes = await res.Body?.transformToByteArray();
      return Readable.from(bytes ? Buffer.from(bytes) : Buffer.alloc(0));
    }

    const fullPath = this.resolveLocalPath(key);
    return createReadStream(fullPath, range ? { start: range.start, end: range.end } : undefined);
  }

  async getS3PresignedUrl(key: string, expiresInSec = 900): Promise<string | null> {
    if (this.driver !== 's3' || !this.s3Client) return null;
    return getSignedUrl(
      this.s3Client,
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      { expiresIn: expiresInSec }
    );
  }

  signStreamToken(payload: Omit<StreamTokenPayload, 'exp'>, ttlSeconds = 900): {
    token: string;
    expiresAt: string;
  } {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const fullPayload: StreamTokenPayload = { ...payload, exp };
    const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(encoded)
      .digest('base64url');
    return {
      token: `${encoded}.${sig}`,
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  }

  verifyStreamToken(token: string): StreamTokenPayload | null {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, providedSig] = parts;
    if (!encoded || !providedSig) return null;

    const expectedSig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(encoded)
      .digest('base64url');

    const a = Buffer.from(providedSig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    try {
      const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as StreamTokenPayload;
      if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  buildSignedPlayUrl(token: string, baseApiUrl: string): string {
    const base = this.cdnBaseUrl || `${baseApiUrl}/api/v1/streaming`;
    return `${base}/play?token=${encodeURIComponent(token)}`;
  }
}
