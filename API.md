# Sonora — API Contract Specification

Base URL: `/api/v1` (Auth routes handled under `/api/auth/*` via Better Auth + `/api/v1/auth/*` helpers).

All JSON responses follow a consistent envelope:

```json
{
  "success": true,
  "data": {},
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 100
  }
}
```

Error responses:

```json
{
  "success": false,
  "error": {
    "code": "FORBIDDEN",
    "message": "Premium subscription required for Lossless audio",
    "details": null
  }
}
```

## Endpoints by Domain

### Auth (`/api/auth/*` & `/api/v1/auth`)
- `POST /api/auth/sign-up/email` — Register new user
- `POST /api/auth/sign-in/email` — Login with email/password
- `POST /api/auth/sign-out` — Logout current session
- `GET /api/auth/session` — Get current session & user
- `GET /api/auth/callback/google` — Google OAuth callback
- `POST /api/auth/forget-password` — Request password reset
- `POST /api/auth/reset-password` — Complete password reset
- `GET /api/v1/auth/sessions` — List active user sessions
- `DELETE /api/v1/auth/sessions/:id` — Revoke specific session

### Users (`/api/v1/users`)
- `GET /api/v1/users/me` — Current user profile + subscription entitlements
- `PATCH /api/v1/users/me` — Update profile, privacy controls, preferences
- `POST /api/v1/users/me/avatar` — Upload user avatar
- `DELETE /api/v1/users/me` — Delete account (soft/hard purge)
- `GET /api/v1/users/:id` — Public user profile (playlists, followers)

### Catalog: Tracks, Artists, Albums, Podcasts (`/api/v1/tracks`, `/artists`, `/albums`, `/podcasts`)
- `GET /api/v1/tracks` — List/filter tracks (genre, mood, trending, new)
- `GET /api/v1/tracks/:id` — Track detail with artist, album, renditions, lyrics availability
- `GET /api/v1/tracks/:id/similar` — Content + vector similarity tracks
- `GET /api/v1/artists` — List/discover artists
- `GET /api/v1/artists/:id` — Artist detail, top tracks, albums, similar artists
- `GET /api/v1/albums` — List/filter albums (new releases, popular)
- `GET /api/v1/albums/:id` — Album detail + ordered tracklist
- `GET /api/v1/podcasts` & `GET /api/v1/podcasts/:id` — Podcasts and episodes

### Streaming (`/api/v1/streaming`)
- `GET /api/v1/streaming/tracks/:trackId/url?quality=STANDARD|HIGH|LOSSLESS&format=hls|mp3` — Returns signed short-lived playback URL (verifies auth & subscription entitlements)
- `GET /api/v1/streaming/play` — Validates HMAC signature & expiry, supports HTTP `Range` (`206 Partial Content`) or serves HLS manifests/segments with secure cache headers
- `GET /api/v1/streaming/artwork/:key` — Serves cover artwork with CDN cache headers

### Player & Queue (`/api/v1/player`, `/api/v1/queue`)
- `GET /api/v1/player/state` — Synced player state
- `PUT /api/v1/player/state` — Save current track, position, shuffle, repeat, volume
- `POST /api/v1/player/events` — Record playback event (`PLAY`, `PAUSE`, `COMPLETE`, `SKIP`, `SEEK`) & update listening history
- `GET /api/v1/queue` — Get persistent playback queue
- `PUT /api/v1/queue` — Replace or reorder queue
- `POST /api/v1/queue/items` — Add track to queue
- `DELETE /api/v1/queue/items/:itemId` — Remove item from queue

### Playlists (`/api/v1/playlists`)
- `GET /api/v1/playlists` — Featured / public / current user's playlists
- `POST /api/v1/playlists` — Create playlist
- `GET /api/v1/playlists/:id` — Get playlist with tracks & collaborators
- `PATCH /api/v1/playlists/:id` — Update metadata, visibility, collaborative flag (checks version)
- `DELETE /api/v1/playlists/:id` — Delete playlist
- `POST /api/v1/playlists/:id/cover` — Upload custom cover image
- `POST /api/v1/playlists/:id/tracks` — Add track (with duplicate prevention)
- `DELETE /api/v1/playlists/:id/tracks/:trackId` — Remove track
- `PATCH /api/v1/playlists/:id/tracks/reorder` — Reorder tracks atomically with optimistic concurrency
- `POST /api/v1/playlists/:id/collaborators` — Add collaborator
- `DELETE /api/v1/playlists/:id/collaborators/:userId` — Remove collaborator
- `POST /api/v1/playlists/:id/follow` & `DELETE /api/v1/playlists/:id/follow`

### Library (`/api/v1/library`)
- `GET /api/v1/library/overview` — Liked tracks count, playlists, saved albums, followed artists
- `GET /api/v1/library/liked-tracks`, `POST /api/v1/library/liked-tracks/:trackId`, `DELETE /api/v1/library/liked-tracks/:trackId`
- `GET /api/v1/library/albums`, `POST /api/v1/library/albums/:albumId`, `DELETE /api/v1/library/albums/:albumId`
- `GET /api/v1/library/artists`, `POST /api/v1/library/artists/:artistId`, `DELETE /api/v1/library/artists/:artistId`
- `GET /api/v1/library/recently-played`
- `GET /api/v1/library/downloads`, `POST /api/v1/library/downloads/:trackId` (Premium only), `DELETE /api/v1/library/downloads/:trackId`

### Search (`/api/v1/search`)
- `GET /api/v1/search?q=...&type=all|tracks|albums|artists|playlists|podcasts&genre=...&page=1&limit=20`
- `GET /api/v1/search/suggestions?q=...`
- `GET /api/v1/search/trending`
- `GET /api/v1/search/history`, `DELETE /api/v1/search/history`

### Lyrics (`/api/v1/lyrics`)
- `GET /api/v1/lyrics/track/:trackId` — Timed LRC lines + plain text

### Recommendations & Discovery (`/api/v1/recommendations`)
- `GET /api/v1/recommendations/home` — Personalized home shelves (Discover Weekly, Daily Mixes, Trending, New Releases, Popular Albums, Genres, Moods, Featured Playlists, Artist Recommendations)
- `GET /api/v1/recommendations/discover-weekly`
- `GET /api/v1/recommendations/daily-mixes`
- `GET /api/v1/recommendations/radio/:seedType/:seedId` — Track/Artist/Genre radio queue
- `GET /api/v1/recommendations/moods/:mood`

### Social (`/api/v1/social`)
- `POST /api/v1/social/follow/:userId` & `DELETE /api/v1/social/follow/:userId`
- `GET /api/v1/social/friends-activity`
- `POST /api/v1/social/sessions` — Create shared listening session
- `GET /api/v1/social/sessions/:code` — Join/inspect shared listening session
- WebSocket namespace `/realtime`: collaborative playlist edits, listening session sync (`join_session`, `sync_playback`, `session_queue_add`), friend activity broadcasts.

### Subscriptions & Payments (`/api/v1/subscriptions`, `/api/v1/payments`)
- `GET /api/v1/subscriptions/plans` — Available plans & pricing (USD / INR)
- `GET /api/v1/subscriptions/me` — Active subscription & entitlements
- `POST /api/v1/subscriptions/cancel` & `POST /api/v1/subscriptions/resume` & `POST /api/v1/subscriptions/change-plan`
- `POST /api/v1/payments/checkout` — Create Stripe or Razorpay checkout session
- `POST /api/v1/payments/webhooks/stripe` — Stripe webhook verification
- `POST /api/v1/payments/webhooks/razorpay` — Razorpay webhook verification
- `GET /api/v1/payments/history` — User payment history

### Notifications (`/api/v1/notifications`)
- `GET /api/v1/notifications`
- `PATCH /api/v1/notifications/:id/read` & `POST /api/v1/notifications/read-all`

### Admin (`/api/v1/admin`) — Requires `ADMIN` or `MODERATOR` role
- `GET /api/v1/admin/analytics/overview` — Real DB metrics (DAU/MAU, streams, revenue, top tracks, growth)
- `POST /api/v1/admin/uploads/audio` — Upload authorized audio file & dispatch FFmpeg BullMQ job
- `GET /api/v1/admin/uploads` — Monitor upload/transcoding jobs & retry failed jobs
- `POST /api/v1/admin/uploads/:jobId/retry`
- CRUD + bulk actions for `/tracks`, `/albums`, `/artists`, `/genres`, `/users`, `/playlists`, `/subscriptions`, `/audit-logs`.
