import { z } from 'zod';

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
  username: z
    .string()
    .trim()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_]+$/, 'Username may contain letters, numbers, and underscores')
    .optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  username: z
    .string()
    .trim()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_]+$/)
    .optional(),
  bio: z.string().max(300).optional(),
  country: z.string().length(2).optional(),
  isProfilePublic: z.boolean().optional(),
  showListeningActivity: z.boolean().optional(),
  preferredQuality: z.enum(['STANDARD', 'HIGH', 'LOSSLESS']).optional(),
  crossfadeSeconds: z.coerce.number().int().min(0).max(12).optional(),
  explicitFilter: z.boolean().optional(),
});

export const createPlaylistSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().max(400).optional(),
  isPublic: z.boolean().default(true),
  isCollaborative: z.boolean().default(false),
});

export const updatePlaylistSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().max(400).nullable().optional(),
  isPublic: z.boolean().optional(),
  isCollaborative: z.boolean().optional(),
  expectedVersion: z.coerce.number().int().positive().optional(),
});

export const addTrackToPlaylistSchema = z.object({
  trackId: z.string().uuid(),
  position: z.coerce.number().int().min(0).optional(),
});

export const reorderPlaylistTracksSchema = z.object({
  trackIds: z.array(z.string().uuid()).min(1),
  expectedVersion: z.coerce.number().int().positive().optional(),
});

export const addCollaboratorSchema = z.object({
  userId: z.string().uuid(),
  canEdit: z.boolean().default(true),
});

export const playbackEventSchema = z.object({
  trackId: z.string().uuid(),
  eventType: z.enum(['PLAY', 'PAUSE', 'COMPLETE', 'SKIP', 'SEEK']),
  positionSec: z.coerce.number().min(0).default(0),
  durationListenedSec: z.coerce.number().min(0).default(0),
  quality: z.enum(['STANDARD', 'HIGH', 'LOSSLESS']).default('STANDARD'),
  source: z.string().max(64).default('web'),
});

export const playerStateSchema = z.object({
  currentTrackId: z.string().uuid().nullable().optional(),
  positionSec: z.coerce.number().min(0).default(0),
  isPlaying: z.boolean().default(false),
  shuffle: z.boolean().default(false),
  repeatMode: z.enum(['OFF', 'ALL', 'ONE']).default('OFF'),
  volume: z.coerce.number().min(0).max(1).default(0.85),
  playbackSpeed: z.coerce.number().min(0.5).max(2).default(1),
});

export const queueUpdateSchema = z.object({
  trackIds: z.array(z.string().uuid()).max(500),
});

export const queueAddSchema = z.object({
  trackId: z.string().uuid(),
  insertNext: z.boolean().default(false),
});

export const searchQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(120).default(''),
  type: z
    .enum(['all', 'tracks', 'albums', 'artists', 'playlists', 'podcasts'])
    .default('all'),
  genre: z.string().trim().max(64).optional(),
  mood: z.string().trim().max(64).optional(),
  explicit: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export const checkoutSchema = z.object({
  planId: z.enum(['PREMIUM_MONTHLY', 'PREMIUM_YEARLY']),
  provider: z.enum(['STRIPE', 'RAZORPAY']),
  currency: z.enum(['USD', 'INR']).default('USD'),
});

export const createArtistSchema = z.object({
  name: z.string().trim().min(1).max(120),
  bio: z.string().max(2000).optional(),
  imageUrl: z.string().url().optional().or(z.literal('')),
  bannerUrl: z.string().url().optional().or(z.literal('')),
  verified: z.boolean().default(false),
});

export const createAlbumSchema = z.object({
  title: z.string().trim().min(1).max(150),
  artistId: z.string().uuid(),
  albumType: z.enum(['ALBUM', 'SINGLE', 'EP', 'COMPILATION']).default('ALBUM'),
  releaseDate: z.string(),
  coverUrl: z.string().optional(),
  label: z.string().max(120).optional(),
});

export const createTrackSchema = z.object({
  title: z.string().trim().min(1).max(150),
  artistId: z.string().uuid(),
  albumId: z.string().uuid().optional().nullable(),
  durationSec: z.coerce.number().int().min(1).max(7200),
  trackNumber: z.coerce.number().int().min(1).default(1),
  explicit: z.boolean().default(false),
  mood: z.string().max(64).optional(),
  bpm: z.coerce.number().int().min(40).max(240).optional(),
  energy: z.coerce.number().min(0).max(1).optional(),
  valence: z.coerce.number().min(0).max(1).optional(),
  danceability: z.coerce.number().min(0).max(1).optional(),
  genreIds: z.array(z.string().uuid()).default([]),
  lyricsLrc: z.string().optional(),
  isPublished: z.boolean().default(true),
});

export const createGenreSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().max(300).optional(),
  colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#1DB954'),
});

export const updateUserRoleSchema = z.object({
  role: z.enum(['USER', 'ARTIST', 'MODERATOR', 'ADMIN']),
});

export const bulkIdsSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(100),
  action: z.enum(['PUBLISH', 'UNPUBLISH', 'DELETE']),
});

export const createListeningSessionSchema = z.object({
  name: z.string().trim().min(2).max(80),
  trackId: z.string().uuid().optional(),
});
