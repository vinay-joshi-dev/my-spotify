import { describe, it, expect } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { transcodeAudioFile } from './transcoder.js';

function createTinyWav(): Buffer {
  const sampleRate = 22050;
  const numSamples = sampleRate * 1; // 1 second stereo
  const dataLen = numSamples * 4;
  const buf = Buffer.alloc(44 + dataLen);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataLen, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataLen, 40);
  for (let i = 0; i < numSamples; i++) {
    const val = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 16000);
    buf.writeInt16LE(val, 44 + i * 4);
    buf.writeInt16LE(val, 44 + i * 4 + 2);
  }
  return buf;
}

describe('FFmpeg Audio Transcoder', () => {
  it('transcodes WAV into multi-bitrate MP3 renditions and HLS segments', async () => {
    const tmpWav = path.join(os.tmpdir(), `sonora-test-${Date.now()}.wav`);
    await fs.writeFile(tmpWav, createTinyWav());
    let workDir = '';

    try {
      const result = await transcodeAudioFile(tmpWav, 'test-track-1');
      workDir = result.workDir;
      expect(result.assets.length).toBe(3);
      expect(result.assets.map((a) => a.quality)).toEqual(['STANDARD', 'HIGH', 'LOSSLESS']);
      for (const asset of result.assets) {
        expect(asset.sizeBytes).toBeGreaterThan(100);
      }
      expect(result.hlsSegments.some((s) => s.storageKey.endsWith('playlist.m3u8'))).toBe(true);
      expect(result.hlsSegments.some((s) => s.storageKey.endsWith('.ts'))).toBe(true);
    } finally {
      await fs.unlink(tmpWav).catch(() => undefined);
      if (workDir) {
        await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
      }
    }
  }, 30000);
});
