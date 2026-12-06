# Sonora — Database Design

## 1. Overview

Sonora uses **PostgreSQL** managed via **Prisma ORM** (`packages/database`). All primary keys are UUIDs (`@default(uuid())`). Full-text search (`tsvector` + GIN) and trigram similarity (`pg_trgm` + GIN) power instant typo-tolerant search, while `pgvector` (`vector(64)`) stores track audio/genre/mood embeddings for fast similarity search (with an indexed fallback representation when running in environments without the `vector` extension compiled).

## 2. Core Models

- **Identity & Auth**: `User`, `Session`, `Account`, `Verification` (Better Auth compatible + `role`, `username`, `privacySettings`).
- **Catalog**: `Artist`, `Album`, `Track`, `TrackRendition`, `Genre`, `TrackGenre`, `Lyrics`, `Podcast`, `Episode`.
- **Playlists & Library**: `Playlist`, `PlaylistTrack` (with unique `(playlistId, trackId)` duplicate prevention + `position`), `PlaylistCollaborator`, `LikedTrack`, `SavedAlbum`, `Follow` (artist or user follow), `Download`.
- **Playback & Queue**: `ListeningHistory`, `PlaybackEvent`, `Queue`, `QueueItem`.
- **Personalization & Search**: `UserPreference`, `Recommendation`, `SearchHistory`.
- **Social & Notifications**: `ListeningSession`, `ListeningSessionMember`, `Notification`.
- **Monetization**: `Subscription`, `Payment`.
- **Governance & Pipeline**: `UploadJob`, `AdminAuditLog`.

## 3. Indexing & Integrity Strategy

- **Foreign Keys & Cascading**: Deleting a `User` cascades to personal sessions, queues, preferences, liked tracks, and owned playlists; deleting a `Track` cascades to `PlaylistTrack`, `LikedTrack`, `Lyrics`, `TrackRendition`, and `TrackGenre`.
- **Concurrency & Ordering**: `PlaylistTrack` and `QueueItem` use integer `position` wrapped in Prisma `$transaction` updates with optimistic version checks (`Playlist.version`) to handle concurrent reordering safely.
- **Search Indexes**: Custom SQL migration creates `pg_trgm` GIN indexes on `Track.title`, `Artist.name`, `Album.title`, `Playlist.name`, and `Podcast.title`, plus weighted `tsvector` expressions for relevance ranking.
- **Vector Similarity**: `Track.embedding` (`Float[]` + optional `vector` column in SQL) enables cosine similarity queries for "Similar Songs", "Daily Mixes", and "Radio".
