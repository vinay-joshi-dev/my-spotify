'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Play, Radio, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { apiFetch, resolveAssetUrl } from '@/lib/api';
import { usePlayerStore } from '@/stores/player-store';
import { TrackRow } from '@/components/track-row';
import { AddToPlaylistDialog } from '@/components/add-to-playlist-dialog';
import { Skeleton, Badge } from '@sonora/ui';
import type { AlbumSummary, ArtistSummary, PlaylistSummary, TrackSummary } from '@sonora/shared';

interface DailyMix {
  id: string;
  title: string;
  subtitle: string;
  colorHex: string;
  genreSlug: string;
  coverUrl: string | null;
  tracks: TrackSummary[];
}

interface GenreItem {
  id: string;
  name: string;
  slug: string;
  colorHex: string;
}

interface HomeFeedResponse {
  recentlyPlayed: TrackSummary[];
  discoverWeekly: (TrackSummary & { reason?: string })[];
  dailyMixes: DailyMix[];
  trendingTracks: TrackSummary[];
  newReleases: AlbumSummary[];
  popularAlbums: AlbumSummary[];
  featuredPlaylists: PlaylistSummary[];
  recommendedArtists: ArtistSummary[];
  genres: GenreItem[];
  moods: string[];
}

export default function HomePage() {
  const playTrack = usePlayerStore((s) => s.playTrack);
  const setQueue = usePlayerStore((s) => s.setQueue);
  const [selectedMood, setSelectedMood] = useState<string | null>(null);
  const [selectedGenre, setSelectedGenre] = useState<string | null>(null);
  const [onlineTopic, setOnlineTopic] = useState<string>('Trending');
  const [playlistModalTrack, setPlaylistModalTrack] = useState<TrackSummary | null>(null);

  const { data: home, isLoading, error } = useQuery({
    queryKey: ['home'],
    queryFn: () => apiFetch<HomeFeedResponse>('/api/v1/recommendations/home'),
  });

  const { data: onlineTracks, isFetching: isFetchingOnline } = useQuery({
    queryKey: ['tracks', 'online', onlineTopic],
    queryFn: () =>
      onlineTopic === 'Trending'
        ? apiFetch<TrackSummary[]>('/api/v1/tracks/online/trending')
        : apiFetch<TrackSummary[]>(
            `/api/v1/tracks/online/search?q=${encodeURIComponent(onlineTopic)}`
          ),
  });

  const { data: filteredTracks } = useQuery({
    queryKey: ['tracks', 'filter', selectedMood, selectedGenre],
    queryFn: async () => {
      const params = new URLSearchParams({ limit: '12' });
      if (selectedMood) params.set('mood', selectedMood);
      if (selectedGenre) params.set('genre', selectedGenre);
      return apiFetch<TrackSummary[]>(`/api/v1/tracks?${params.toString()}`);
    },
    enabled: Boolean(selectedMood || selectedGenre),
  });

  const startRadio = async (seedType: string, seedId: string) => {
    const radioTracks = await apiFetch<TrackSummary[]>(
      `/api/v1/recommendations/radio/${seedType}/${seedId}`
    );
    if (radioTracks.length > 0) {
      setQueue(radioTracks, 0);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-8">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-52 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-72 rounded-xl" />
      </div>
    );
  }

  if (error || !home) {
    return (
      <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-200">
        Unable to load discovery feed. Ensure the API server is running on port 4000.
      </div>
    );
  }

  return (
    <div className="space-y-10">
      {/* Hero & Mood Filter Pills */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">
              Discover Your Sound
            </h1>
            <p className="text-sm text-neutral-400">
              Personalized mixes, lossless tracks, and curated playlists
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedMood(null);
                setSelectedGenre(null);
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                !selectedMood && !selectedGenre
                  ? 'bg-white text-black'
                  : 'bg-white/10 text-neutral-200 hover:bg-white/20'
              }`}
            >
              All
            </button>
            {home.moods.map((mood) => (
              <button
                key={mood}
                type="button"
                onClick={() => {
                  setSelectedGenre(null);
                  setSelectedMood(selectedMood === mood ? null : mood);
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition cursor-pointer ${
                  selectedMood === mood
                    ? 'bg-[#1ed760] text-black'
                    : 'bg-white/10 text-neutral-200 hover:bg-white/20'
                }`}
              >
                {mood}
              </button>
            ))}
          </div>
        </div>

        {(selectedMood || selectedGenre) && filteredTracks && (
          <div className="rounded-xl border border-white/10 bg-[#121215] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold capitalize">
                {selectedMood ? `${selectedMood} Mood` : `${selectedGenre} Genre`} Tracks
              </h2>
              <button
                type="button"
                onClick={() => {
                  setSelectedMood(null);
                  setSelectedGenre(null);
                }}
                className="text-xs text-neutral-400 hover:text-white cursor-pointer"
              >
                Clear filter
              </button>
            </div>
            {filteredTracks.length === 0 ? (
              <p className="text-xs text-neutral-400 py-4">No tracks matched this filter.</p>
            ) : (
              <div>
                {filteredTracks.map((t, idx) => (
                  <TrackRow
                    key={t.id}
                    track={t}
                    index={idx}
                    queueContext={filteredTracks}
                    onAddToPlaylist={setPlaylistModalTrack}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Recently Played Quick Grid */}
      {home.recentlyPlayed.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold">Recently Played</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {home.recentlyPlayed.map((track) => (
              <button
                key={track.id}
                type="button"
                onClick={() => playTrack(track, home.recentlyPlayed)}
                className="group flex items-center gap-3 overflow-hidden rounded-lg bg-white/[0.06] hover:bg-white/[0.12] transition text-left cursor-pointer pr-3"
              >
                <img
                  src={resolveAssetUrl(track.coverUrl || track.album?.coverUrl)}
                  alt={track.title}
                  className="h-14 w-14 shrink-0 object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{track.title}</p>
                  <p className="truncate text-xs text-neutral-400">{track.artist.name}</p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1ed760] text-black opacity-0 group-hover:opacity-100 transition shadow-lg">
                  <Play className="h-4 w-4 fill-current ml-0.5" />
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Daily Mixes */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Made For You — Daily Mixes</h2>
          <Badge variant="accent" className="gap-1">
            <Sparkles className="h-3 w-3" /> Hybrid AI
          </Badge>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {home.dailyMixes.map((mix) => (
            <motion.div
              key={mix.id}
              whileHover={{ y: -3 }}
              className="group rounded-xl bg-[#141417] p-3.5 hover:bg-[#1c1c21] transition border border-white/5"
            >
              <div className="relative aspect-square overflow-hidden rounded-lg mb-3 bg-neutral-800">
                {mix.coverUrl && (
                  <img src={resolveAssetUrl(mix.coverUrl)} alt={mix.title} className="h-full w-full object-cover" />
                )}
                <button
                  type="button"
                  onClick={() => mix.tracks.length && setQueue(mix.tracks, 0)}
                  aria-label={`Play ${mix.title}`}
                  className="absolute bottom-2 right-2 flex h-11 w-11 items-center justify-center rounded-full bg-[#1ed760] text-black shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition cursor-pointer"
                >
                  <Play className="h-5 w-5 fill-current ml-0.5" />
                </button>
              </div>
              <p className="font-bold text-sm truncate">{mix.title}</p>
              <p className="text-xs text-neutral-400 line-clamp-2 mt-0.5">{mix.subtitle}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Discover Weekly */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold">Discover Weekly</h2>
            <p className="text-xs text-neutral-400">
              Computed from listening history, vector audio embeddings, and co-listening taste
            </p>
          </div>
          {home.discoverWeekly.length > 0 && (
            <button
              type="button"
              onClick={() => setQueue(home.discoverWeekly, 0)}
              className="rounded-full bg-[#1ed760] px-4 py-1.5 text-xs font-bold text-black hover:bg-[#1fdf64] cursor-pointer"
            >
              Play All
            </button>
          )}
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121215] p-2">
          {home.discoverWeekly.slice(0, 6).map((t, idx) => (
            <TrackRow
              key={t.id}
              track={t}
              index={idx}
              queueContext={home.discoverWeekly}
              onAddToPlaylist={setPlaylistModalTrack}
            />
          ))}
        </div>
      </section>

      {/* New Releases */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">New Releases</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
          {home.newReleases.map((album) => (
            <Link
              key={album.id}
              href={`/album/${album.id}`}
              className="group rounded-xl bg-[#141417] p-3 hover:bg-[#1c1c21] transition border border-white/5"
            >
              <div className="aspect-square overflow-hidden rounded-lg mb-2.5 bg-neutral-800">
                {album.coverUrl && (
                  <img src={resolveAssetUrl(album.coverUrl)} alt={album.title} className="h-full w-full object-cover group-hover:scale-105 transition duration-300" />
                )}
              </div>
              <p className="truncate text-sm font-bold">{album.title}</p>
              <p className="truncate text-xs text-neutral-400 mt-0.5">{album.artist.name}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured Playlists */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">Featured Playlists</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {home.featuredPlaylists.map((pl) => (
            <Link
              key={pl.id}
              href={`/playlist/${pl.id}`}
              className="group rounded-xl bg-[#141417] p-3.5 hover:bg-[#1c1c21] transition border border-white/5"
            >
              <div className="aspect-square overflow-hidden rounded-lg mb-3 bg-neutral-800">
                {pl.coverUrl && (
                  <img src={resolveAssetUrl(pl.coverUrl)} alt={pl.name} className="h-full w-full object-cover" />
                )}
              </div>
              <p className="truncate text-sm font-bold">{pl.name}</p>
              <p className="text-xs text-neutral-400 line-clamp-2 mt-0.5">
                {pl.description || `${pl.trackCount} tracks`}
              </p>
            </Link>
          ))}
        </div>
      </section>

      {/* Recommended Artists + Radio */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">Popular Artists & Radio</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {home.recommendedArtists.map((artist) => (
            <div
              key={artist.id}
              className="group rounded-xl bg-[#141417] p-3 hover:bg-[#1c1c21] transition border border-white/5 text-center"
            >
              <Link href={`/artist/${artist.id}`} className="block">
                <div className="aspect-square overflow-hidden rounded-full mb-3 bg-neutral-800 mx-auto">
                  {artist.imageUrl && (
                    <img src={resolveAssetUrl(artist.imageUrl)} alt={artist.name} className="h-full w-full object-cover" />
                  )}
                </div>
                <p className="truncate text-sm font-bold">{artist.name}</p>
                <p className="text-xs text-neutral-400">Artist</p>
              </Link>
              <button
                type="button"
                onClick={() => void startRadio('artist', artist.id)}
                className="mt-2 inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-neutral-200 hover:bg-[#1ed760] hover:text-black transition cursor-pointer"
              >
                <Radio className="h-3 w-3" /> Start Radio
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Browse Genres */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">Browse by Genre</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {home.genres.map((genre) => (
            <button
              key={genre.id}
              type="button"
              onClick={() => {
                setSelectedMood(null);
                setSelectedGenre(genre.slug);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              style={{ backgroundColor: genre.colorHex }}
              className="h-24 rounded-xl p-4 text-left font-extrabold text-white shadow-md hover:brightness-110 transition cursor-pointer flex flex-col justify-between"
            >
              <span className="text-base">{genre.name}</span>
              <span className="text-[11px] font-medium text-white/80">Explore tracks</span>
            </button>
          ))}
        </div>
      </section>

      {/* Trending Now */}
      <section className="space-y-3">
        <h2 className="text-xl font-bold">Trending Now</h2>
        <div className="rounded-xl border border-white/10 bg-[#121215] p-2">
          {home.trendingTracks.map((t, idx) => (
            <TrackRow
              key={t.id}
              track={t}
              index={idx}
              queueContext={home.trendingTracks}
              onAddToPlaylist={setPlaylistModalTrack}
            />
          ))}
        </div>
      </section>

      {/* Live Online Streaming Catalog (Audius Open API) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Stream Online Now</h2>
            <p className="text-xs text-neutral-400">
              Live artist-authorized tracks streamed directly online without uploading files
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {['Trending', 'Bollywood', 'Hindi', 'Lo-Fi', 'Hip-Hop', 'Electronic'].map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => setOnlineTopic(topic)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                  onlineTopic === topic
                    ? 'bg-[#1ed760] text-black'
                    : 'bg-white/10 text-neutral-200 hover:bg-white/20'
                }`}
              >
                {topic}
              </button>
            ))}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121215] p-2">
          {isFetchingOnline && !onlineTracks ? (
            <div className="p-4 space-y-2">
              <Skeleton className="h-12 rounded-lg" />
              <Skeleton className="h-12 rounded-lg" />
              <Skeleton className="h-12 rounded-lg" />
            </div>
          ) : onlineTracks && onlineTracks.length > 0 ? (
            onlineTracks.map((t, idx) => (
              <TrackRow
                key={t.id}
                track={t}
                index={idx}
                queueContext={onlineTracks}
                onAddToPlaylist={setPlaylistModalTrack}
              />
            ))
          ) : (
            <p className="p-6 text-center text-xs text-neutral-400">
              No online tracks returned right now. Try another category or check internet access.
            </p>
          )}
        </div>
      </section>

      <AddToPlaylistDialog track={playlistModalTrack} onClose={() => setPlaylistModalTrack(null)} />
    </div>
  );
}
