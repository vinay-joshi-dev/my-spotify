# Sonora — System Architecture

## 1. Overview

**Sonora** is a production-oriented, full-stack music streaming platform built as a TypeScript monorepo. It provides real adaptive audio streaming (HLS + range-request fallback), persistent cross-route playback, real-time collaborative listening via WebSockets, hybrid recommendations (collaborative filtering + content-based + pgvector similarity), Stripe & Razorpay subscriptions with server-side entitlement checks, and a full admin management console.

## 2. Monorepo Structure

```text
.
├── apps/
│   ├── web/        # Next.js 16 (App Router) + React 19.2 + Tailwind CSS 4 + Zustand + TanStack Query
│   ├── api/        # NestJS + Fastify adapter + Better Auth + WebSockets + BullMQ producers
│   └── worker/     # BullMQ consumer + FFmpeg audio transcoder & HLS segmenter
├── packages/
│   ├── config/     # Shared TS/ESLint/env validation configuration
│   ├── shared/     # Domain types, API contracts, error codes, constants
│   ├── validation/ # Zod schemas shared across frontend forms and backend DTOs
│   ├── database/   # Prisma schema, PostgreSQL migrations (pgvector, FTS, pg_trgm), seed scripts
│   └── ui/         # Reusable Radix UI / shadcn-style UI primitives
└── infra/          # Dockerfiles, Nginx/CDN edge config, local MinIO setup
```

## 3. Architectural Principles

1. **Strict Separation of Concerns**: `apps/web` communicates strictly with `apps/api` over typed REST endpoints and WebSocket channels. Business logic, entitlement checks, and storage signing live exclusively in `apps/api` and `apps/worker`.
2. **Audio Playback Continuity**: The audio engine (`HTMLAudioElement` dual-deck + `hls.js`) is mounted once in the root application provider, preserving playback state, buffering, crossfade, and Media Session integration across all route transitions.
3. **Zero Trust on Client State**: Subscription tiers, audio quality access (`HIGH` / `LOSSLESS`), offline downloads, and admin privileges are always verified server-side via guards and signed short-lived playback URLs.
4. **Streaming Pipeline**:
   - Admin uploads original audio -> validated -> saved to private S3/MinIO object storage (`originals/`).
   - `TracksService` / `AdminService` enqueues an `audio-transcode` job in BullMQ (`Redis`).
   - `apps/worker` downloads the original, probes metadata with `ffprobe`, transcodes into AAC/MP3 renditions (128k, 256k, 320k) + HLS master/variant playlists & `.ts`/`.m4s` segments via `ffmpeg`, uploads to `streams/` bucket/prefix, and updates `Track` + `TrackRendition` status in PostgreSQL.
   - Playback requests hit `GET /api/v1/streaming/tracks/:trackId/url` -> entitlement check -> HMAC-signed expiring URL -> `GET /api/v1/streaming/play` (supporting HTTP `Range: bytes=...`, `206 Partial Content`, CDN cache headers, or S3 presigned redirects).

## 4. NestJS Backend Modules (`apps/api`)

| Module | Responsibility |
| --- | --- |
| `AuthModule` | Better Auth integration (email/password, Google OAuth, email verification, password reset), session guards, RBAC |
| `UsersModule` | Profile management, avatar upload, privacy settings, account deletion |
| `TracksModule` | Track CRUD, metadata, audio features, play count increments |
| `ArtistsModule` | Artist profiles, discography, monthly listeners, top tracks, similar artists |
| `AlbumsModule` | Album metadata, tracklists, release types, save/unsave |
| `PlaylistsModule` | Playlist CRUD, track add/remove/reorder with optimistic concurrency, duplicate prevention, collaborators, sharing |
| `LibraryModule` | Liked songs, saved albums, followed artists, recently played, offline downloads |
| `SearchModule` | PostgreSQL FTS + `pg_trgm` fuzzy/typo-tolerant search, suggestions, history, trending |
| `PlayerModule` | Playback state sync across devices, playback events |
| `StreamingModule` | Signed stream URL generation, range-request streaming, HLS manifest/segment delivery, quality gating |
| `QueueModule` | Persistent user playback queue (`add`, `remove`, `reorder`, `clear`, `next`) |
| `LyricsModule` | Synced LRC & plain lyrics retrieval and admin management |
| `RecommendationsModule` | Hybrid engine: listening history, co-occurrence collaborative filtering, genre/audio-feature content filtering, pgvector similarity |
| `SocialModule` | Follow/unfollow users, friend activity, WebSocket gateway for live collaborative playlists & shared listening sessions |
| `SubscriptionModule` | Free & Premium plans, entitlement resolution, renewal/cancellation/upgrade/downgrade |
| `PaymentsModule` | Stripe & Razorpay checkout sessions, signature-verified webhooks, payment history |
| `NotificationsModule` | In-app notifications (new releases, playlist invites, billing alerts) + real-time push |
| `AnalyticsModule` | Listening stats, stream completion tracking, artist/platform metrics |
| `AdminModule` | Role-protected dashboard analytics, bulk content/user moderation, upload jobs, audit logs |

## 5. Observability & Security

- **Security**: Helmet headers, strict CORS, rate limiting (`@fastify/rate-limit`), HttpOnly Secure cookies, CSRF origin validation, Zod validation pipes, HMAC-signed stream tokens, RBAC (`USER`, `ARTIST`, `MODERATOR`, `ADMIN`).
- **Observability**: Structured JSON logging (Pino), Sentry error tracking hook, OpenTelemetry tracing bootstrap, health & readiness endpoints (`/health`, `/ready`).
