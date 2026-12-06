import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { StorageService } from '../common/storage.service.js';
import { cosineSimilarity, formatDuration, parseLrcLyrics, slugify } from '@sonora/shared';

const rootEnv = path.resolve(import.meta.dirname, '../../../../.env');
if (fs.existsSync(rootEnv)) {
  dotenv.config({ path: rootEnv });
}
dotenv.config();

describe('Shared Domain Utilities', () => {
  it('formats track durations cleanly', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(245)).toBe('4:05');
  });

  it('parses synced LRC timestamps in milliseconds', () => {
    const lines = parseLrcLyrics('[00:01.50] First line\n[01:02.000] Second line');
    expect(lines).toEqual([
      { timeMs: 1500, text: 'First line' },
      { timeMs: 62000, text: 'Second line' },
    ]);
  });

  it('computes cosine similarity accurately', () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBeCloseTo(0);
    expect(cosineSimilarity([], [])).toBe(0);
  });

  it('slugifies titles safely', () => {
    expect(slugify('Midnight Telemetry (2026)!')).toBe('midnight-telemetry-2026');
  });
});

describe('StorageService HMAC Stream Signing', () => {
  const storage = new StorageService();

  it('signs and verifies valid stream tokens', () => {
    const { token } = storage.signStreamToken(
      {
        trackId: 'track-123',
        userId: 'user-456',
        quality: 'HIGH',
        key: 'tracks/sample.wav',
      },
      60
    );
    const verified = storage.verifyStreamToken(token);
    expect(verified).not.toBeNull();
    expect(verified?.trackId).toBe('track-123');
    expect(verified?.quality).toBe('HIGH');
  });

  it('rejects tampered or expired stream tokens', () => {
    const { token } = storage.signStreamToken(
      {
        trackId: 'track-123',
        userId: null,
        quality: 'STANDARD',
        key: 'tracks/sample.wav',
      },
      -5
    );
    expect(storage.verifyStreamToken(token)).toBeNull();
    expect(storage.verifyStreamToken(`${token}tamper`)).toBeNull();
  });
});

describe('API Integration Suite (when DATABASE_URL is available)', () => {
  const shouldRunDb = Boolean(process.env.RUN_DB_TESTS === 'true');

  if (!shouldRunDb) {
    it.skip('DB integration tests skipped (set RUN_DB_TESTS=true to run against PostgreSQL)', () => {});
    return;
  }

  let app: Awaited<ReturnType<typeof import('../main.js').createApp>>;

  beforeAll(async () => {
    const { createApp } = await import('../main.js');
    app = await createApp();
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /health returns ok', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.status).toBe('ok');
  });

  it('GET /api/v1/recommendations/home returns real seeded catalog', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/recommendations/home' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.trendingTracks.length).toBeGreaterThan(0);
    expect(body.data.newReleases.length).toBeGreaterThan(0);
  });

  it('GET /api/v1/search returns real matching tracks', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/search?q=Aurora' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.tracks.some((t: { title: string }) => t.title.includes('Aurora'))).toBe(true);
  });

  it('enforces 206 Partial Content Range requests on signed stream URLs', async () => {
    const home = await app.inject({ method: 'GET', url: '/api/v1/recommendations/home' });
    const trackId = home.json().data.trendingTracks[0].id as string;

    const urlRes = await app.inject({
      method: 'GET',
      url: `/api/v1/streaming/tracks/${trackId}/url?quality=LOSSLESS`,
    });
    expect(urlRes.statusCode).toBe(200);
    const streamPayload = urlRes.json().data;
    // Guest user downgraded from LOSSLESS to STANDARD server-side
    expect(streamPayload.quality).toBe('STANDARD');

    const playPath = new URL(streamPayload.url).pathname + new URL(streamPayload.url).search;
    const rangeRes = await app.inject({
      method: 'GET',
      url: playPath,
      headers: { range: 'bytes=0-1023' },
    });
    expect(rangeRes.statusCode).toBe(206);
    expect(rangeRes.headers['content-range']).toMatch(/^bytes 0-1023\//);
  });

  it('protects /api/v1/admin/* from unauthenticated requests', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/admin/analytics/overview' });
    expect(res.statusCode).toBe(401);
  });

  it('authenticates seeded user via Better Auth, enforces non-admin RBAC, and persists playlists', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/sign-in/email',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ email: 'alex@sonora.local', password: 'User1234!' }),
    });
    expect(loginRes.statusCode).toBe(200);
    const setCookie = loginRes.headers['set-cookie'];
    const cookieHeader = Array.isArray(setCookie)
      ? setCookie.map((c) => c.split(';')[0]).join('; ')
      : String(setCookie || '').split(';')[0];
    expect(cookieHeader).toContain('better-auth');

    // Non-admin blocked from admin endpoints (403)
    const adminRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/analytics/overview',
      headers: { cookie: cookieHeader },
    });
    expect(adminRes.statusCode).toBe(403);

    // Authenticated user gets HIGH/LOSSLESS stream URL
    const home = await app.inject({ method: 'GET', url: '/api/v1/recommendations/home' });
    const trackId = home.json().data.trendingTracks[0].id as string;
    const urlRes = await app.inject({
      method: 'GET',
      url: `/api/v1/streaming/tracks/${trackId}/url?quality=LOSSLESS`,
      headers: { cookie: cookieHeader },
    });
    expect(urlRes.statusCode).toBe(200);
    expect(urlRes.json().data.quality).toBe('LOSSLESS');

    // Create playlist, add track, prevent duplicate, then clean up
    const createPl = await app.inject({
      method: 'POST',
      url: '/api/v1/playlists',
      headers: { cookie: cookieHeader, 'content-type': 'application/json' },
      payload: JSON.stringify({ name: 'Integration Test Mix', isPublic: true }),
    });
    expect(createPl.statusCode).toBe(201);
    const playlistId = createPl.json().data.id as string;

    const addTrack = await app.inject({
      method: 'POST',
      url: `/api/v1/playlists/${playlistId}/tracks`,
      headers: { cookie: cookieHeader, 'content-type': 'application/json' },
      payload: JSON.stringify({ trackId }),
    });
    expect(addTrack.statusCode).toBe(201);

    const dupTrack = await app.inject({
      method: 'POST',
      url: `/api/v1/playlists/${playlistId}/tracks`,
      headers: { cookie: cookieHeader, 'content-type': 'application/json' },
      payload: JSON.stringify({ trackId }),
    });
    expect(dupTrack.statusCode).toBe(409);

    const delPl = await app.inject({
      method: 'DELETE',
      url: `/api/v1/playlists/${playlistId}`,
      headers: { cookie: cookieHeader },
    });
    expect(delPl.statusCode).toBe(200);
  });
});
