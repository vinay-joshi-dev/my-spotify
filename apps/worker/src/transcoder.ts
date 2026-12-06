import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const require = createRequire(import.meta.url);
const ffmpegPath = require('ffmpeg-static') as string | null;

export interface TranscodedAsset {
  quality: 'STANDARD' | 'HIGH' | 'LOSSLESS';
  format: 'mp3' | 'aac' | 'hls';
  bitrate: number;
  localPath: string;
  storageKey: string;
  sizeBytes: number;
}

function runFfmpeg(args: string[]): Promise<void> {
  const binary: string = ffmpegPath || 'ffmpeg';
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code: number | null) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-500)}`));
    });
  });
}

export async function transcodeAudioFile(
  inputPath: string,
  trackId: string,
  onProgress?: (pct: number) => Promise<void>
): Promise<{
  workDir: string;
  assets: TranscodedAsset[];
  hlsSegments: { localPath: string; storageKey: string }[];
  hlsManifestKey: string;
}> {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), `sonora-${trackId}-`));
  const assets: TranscodedAsset[] = [];

  const targets: { quality: 'STANDARD' | 'HIGH' | 'LOSSLESS'; bitrate: number; flag: string }[] = [
    { quality: 'STANDARD', bitrate: 128, flag: '128k' },
    { quality: 'HIGH', bitrate: 256, flag: '256k' },
    { quality: 'LOSSLESS', bitrate: 320, flag: '320k' },
  ];

  for (let i = 0; i < targets.length; i++) {
    const t = targets[i]!;
    const outFile = path.join(workDir, `${t.quality.toLowerCase()}.mp3`);
    await runFfmpeg(['-y', '-i', inputPath, '-vn', '-c:a', 'libmp3lame', '-b:a', t.flag, outFile]);
    const stat = await fs.stat(outFile);
    assets.push({
      quality: t.quality,
      format: 'mp3',
      bitrate: t.bitrate,
      localPath: outFile,
      storageKey: `streams/${trackId}/${t.quality.toLowerCase()}.mp3`,
      sizeBytes: stat.size,
    });
    if (onProgress) await onProgress(25 + (i + 1) * 18);
  }

  // Generate HLS playlist & segments
  const hlsDir = path.join(workDir, 'hls');
  await fs.mkdir(hlsDir, { recursive: true });
  const manifestPath = path.join(hlsDir, 'playlist.m3u8');
  await runFfmpeg([
    '-y',
    '-i',
    inputPath,
    '-vn',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-hls_time',
    '6',
    '-hls_playlist_type',
    'vod',
    '-hls_segment_filename',
    path.join(hlsDir, 'seg_%03d.ts'),
    manifestPath,
  ]);

  const hlsFiles = await fs.readdir(hlsDir);
  const hlsSegments = hlsFiles.map((f) => ({
    localPath: path.join(hlsDir, f),
    storageKey: `streams/${trackId}/hls/${f}`,
  }));

  if (onProgress) await onProgress(92);

  return {
    workDir,
    assets,
    hlsSegments,
    hlsManifestKey: `streams/${trackId}/hls/playlist.m3u8`,
  };
}
