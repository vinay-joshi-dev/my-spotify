export type UserRole = 'USER' | 'ARTIST' | 'MODERATOR' | 'ADMIN';
export type SubscriptionTier = 'FREE' | 'PREMIUM_MONTHLY' | 'PREMIUM_YEARLY';
export type SubscriptionStatus = 'ACTIVE' | 'PAST_DUE' | 'CANCELED' | 'TRIALING' | 'EXPIRED';
export type AudioQuality = 'STANDARD' | 'HIGH' | 'LOSSLESS';
export type RepeatMode = 'OFF' | 'ALL' | 'ONE';
export type PlaybackEventType = 'PLAY' | 'PAUSE' | 'COMPLETE' | 'SKIP' | 'SEEK';
export type UploadStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface Entitlements {
  tier: SubscriptionTier;
  isPremium: boolean;
  maxAudioQuality: AudioQuality;
  offlineDownloads: boolean;
  adFree: boolean;
  collaborativeSessions: boolean;
  maxQueueItems: number;
}

export interface ArtistSummary {
  id: string;
  name: string;
  slug: string;
  imageUrl: string | null;
  verified: boolean;
  monthlyListeners: number;
}

export interface AlbumSummary {
  id: string;
  title: string;
  slug: string;
  coverUrl: string | null;
  releaseDate: string;
  albumType: string;
  artist: ArtistSummary;
}

export interface TrackSummary {
  id: string;
  title: string;
  slug: string;
  durationSec: number;
  trackNumber: number;
  explicit: boolean;
  playCount: number;
  audioUrl: string | null;
  hlsManifestUrl: string | null;
  coverUrl: string | null;
  mood: string | null;
  bpm: number | null;
  artist: ArtistSummary;
  album: {
    id: string;
    title: string;
    coverUrl: string | null;
  } | null;
  genres?: { id: string; name: string; slug: string }[];
  isLiked?: boolean;
  hasLyrics?: boolean;
}

export interface PlaylistSummary {
  id: string;
  name: string;
  description: string | null;
  coverUrl: string | null;
  isPublic: boolean;
  isCollaborative: boolean;
  isFeatured: boolean;
  version: number;
  trackCount: number;
  followerCount: number;
  owner: {
    id: string;
    name: string;
    username: string | null;
    image: string | null;
  };
}

export interface LyricLine {
  timeMs: number;
  text: string;
}

export interface StreamUrlPayload {
  trackId: string;
  quality: AudioQuality;
  format: 'hls' | 'audio';
  url: string;
  expiresAt: string;
  mimeType: string;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function parseLrcLyrics(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const pattern = /\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\]\s*(.*)/;

  for (const rawLine of lrc.split(/\r?\n/)) {
    const match = pattern.exec(rawLine.trim());
    if (!match) continue;
    const minutes = Number(match[1]);
    const seconds = Number(match[2]);
    const msRaw = match[3] ?? '0';
    const ms = msRaw.length === 2 ? Number(msRaw) * 10 : Number(msRaw);
    const text = (match[4] ?? '').trim();
    if (text.length > 0) {
      lines.push({
        timeMs: minutes * 60_000 + seconds * 1_000 + ms,
        text,
      });
    }
  }

  return lines.sort((a, b) => a.timeMs - b.timeMs);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
