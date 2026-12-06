'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Search as SearchIcon, X, TrendingUp, History } from 'lucide-react';
import { apiFetch, resolveAssetUrl } from '@/lib/api';
import { TrackRow } from '@/components/track-row';
import { AddToPlaylistDialog } from '@/components/add-to-playlist-dialog';
import { Input, Skeleton } from '@sonora/ui';
import { useSession } from '@/lib/auth-client';
import type { AlbumSummary, ArtistSummary, PlaylistSummary, TrackSummary } from '@sonora/shared';

interface SearchResponse {
  query: string;
  tracks: TrackSummary[];
  albums: AlbumSummary[];
  artists: ArtistSummary[];
  playlists: PlaylistSummary[];
  podcasts: { id: string; title: string; host: string; coverUrl: string | null }[];
}

export default function SearchPage() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const [rawInput, setRawInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeType, setActiveType] = useState<'all' | 'tracks' | 'albums' | 'artists' | 'playlists' | 'podcasts'>('all');
  const [playlistTrack, setPlaylistTrack] = useState<TrackSummary | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(rawInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [rawInput]);

  const { data: results, isLoading } = useQuery({
    queryKey: ['search', debouncedQuery, activeType],
    queryFn: () =>
      apiFetch<SearchResponse>(
        `/api/v1/search?q=${encodeURIComponent(debouncedQuery)}&type=${activeType}`
      ),
  });

  const { data: onlineResults, isFetching: isFetchingOnline } = useQuery({
    queryKey: ['search', 'online', debouncedQuery],
    queryFn: () =>
      apiFetch<TrackSummary[]>(
        `/api/v1/tracks/online/search?q=${encodeURIComponent(debouncedQuery)}`
      ),
    enabled: debouncedQuery.length >= 2 && (activeType === 'all' || activeType === 'tracks'),
  });

  const { data: suggestions } = useQuery({
    queryKey: ['search', 'suggestions', rawInput],
    queryFn: () =>
      apiFetch<{ type: string; id: string; label: string }[]>(
        `/api/v1/search/suggestions?q=${encodeURIComponent(rawInput)}`
      ),
    enabled: rawInput.trim().length >= 2,
  });

  const { data: trending } = useQuery({
    queryKey: ['search', 'trending'],
    queryFn: () =>
      apiFetch<{ terms: string[]; genres: { id: string; name: string; slug: string; colorHex: string }[] }>(
        '/api/v1/search/trending'
      ),
  });

  const { data: history } = useQuery({
    queryKey: ['search', 'history'],
    queryFn: () => apiFetch<{ id: string; query: string }[]>('/api/v1/search/history'),
    enabled: Boolean(session?.user),
  });

  const clearHistory = useMutation({
    mutationFn: () => apiFetch('/api/v1/search/history', { method: 'DELETE' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['search', 'history'] }),
  });

  const types: { key: typeof activeType; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'tracks', label: 'Songs' },
    { key: 'artists', label: 'Artists' },
    { key: 'albums', label: 'Albums' },
    { key: 'playlists', label: 'Playlists' },
    { key: 'podcasts', label: 'Podcasts' },
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="relative max-w-2xl">
          <SearchIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
          <Input
            data-testid="search-input"
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder="What do you want to play?"
            className="pl-10 pr-10 h-12 rounded-full bg-[#1a1a1f] border-white/10 text-base"
          />
          {rawInput && (
            <button
              type="button"
              onClick={() => setRawInput('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {suggestions && suggestions.length > 0 && rawInput !== debouncedQuery && (
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button
                key={`${s.type}-${s.id}`}
                type="button"
                onClick={() => setRawInput(s.label)}
                className="rounded-full bg-white/10 px-3 py-1 text-xs text-neutral-200 hover:bg-white/20 cursor-pointer"
              >
                {s.label}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {types.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveType(t.key)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                activeType === t.key
                  ? 'bg-white text-black'
                  : 'bg-white/10 text-neutral-200 hover:bg-white/20'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* History & Trending when input is empty */}
      {!debouncedQuery && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {history && history.length > 0 && (
            <div className="rounded-xl border border-white/10 bg-[#121215] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-bold">
                  <History className="h-4 w-4 text-neutral-400" /> Recent Searches
                </span>
                <button
                  type="button"
                  onClick={() => clearHistory.mutate()}
                  className="text-xs text-neutral-400 hover:text-white cursor-pointer"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {history.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setRawInput(h.query)}
                    className="rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20 cursor-pointer"
                  >
                    {h.query}
                  </button>
                ))}
              </div>
            </div>
          )}

          {trending && (
            <div className="rounded-xl border border-white/10 bg-[#121215] p-4 space-y-3">
              <span className="flex items-center gap-2 text-sm font-bold">
                <TrendingUp className="h-4 w-4 text-[#1ed760]" /> Trending Searches
              </span>
              <div className="flex flex-wrap gap-2">
                {trending.terms.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setRawInput(term)}
                    className="rounded-full bg-white/10 px-3 py-1.5 text-xs hover:bg-white/20 cursor-pointer"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-14 rounded-lg" />
          ))}
        </div>
      ) : results ? (
        <div className="space-y-8">
          {results.tracks.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-bold">Songs</h2>
              <div className="rounded-xl border border-white/10 bg-[#121215] p-2">
                {results.tracks.map((t, idx) => (
                  <TrackRow
                    key={t.id}
                    track={t}
                    index={idx}
                    queueContext={results.tracks}
                    onAddToPlaylist={setPlaylistTrack}
                  />
                ))}
              </div>
            </section>
          )}

          {results.artists.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-bold">Artists</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
                {results.artists.map((artist) => (
                  <Link
                    key={artist.id}
                    href={`/artist/${artist.id}`}
                    className="rounded-xl bg-[#141417] p-3 hover:bg-[#1c1c21] transition text-center"
                  >
                    <img
                      src={resolveAssetUrl(artist.imageUrl)}
                      alt={artist.name}
                      className="aspect-square w-full rounded-full object-cover mb-2 bg-neutral-800"
                    />
                    <p className="truncate text-sm font-bold">{artist.name}</p>
                    <p className="text-xs text-neutral-400">Artist</p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {results.albums.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-bold">Albums</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
                {results.albums.map((album) => (
                  <Link
                    key={album.id}
                    href={`/album/${album.id}`}
                    className="rounded-xl bg-[#141417] p-3 hover:bg-[#1c1c21] transition"
                  >
                    <img
                      src={resolveAssetUrl(album.coverUrl)}
                      alt={album.title}
                      className="aspect-square w-full rounded-lg object-cover mb-2 bg-neutral-800"
                    />
                    <p className="truncate text-sm font-bold">{album.title}</p>
                    <p className="truncate text-xs text-neutral-400">{album.artist.name}</p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {results.playlists.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-bold">Playlists</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {results.playlists.map((pl) => (
                  <Link
                    key={pl.id}
                    href={`/playlist/${pl.id}`}
                    className="rounded-xl bg-[#141417] p-3 hover:bg-[#1c1c21] transition"
                  >
                    <img
                      src={resolveAssetUrl(pl.coverUrl)}
                      alt={pl.name}
                      className="aspect-square w-full rounded-lg object-cover mb-2 bg-neutral-800"
                    />
                    <p className="truncate text-sm font-bold">{pl.name}</p>
                    <p className="text-xs text-neutral-400">{pl.trackCount} tracks</p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {results.podcasts.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-bold">Podcasts</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {results.podcasts.map((pod) => (
                  <Link
                    key={pod.id}
                    href={`/podcasts?id=${pod.id}`}
                    className="rounded-xl bg-[#141417] p-3 hover:bg-[#1c1c21] transition"
                  >
                    <img
                      src={resolveAssetUrl(pod.coverUrl)}
                      alt={pod.title}
                      className="aspect-square w-full rounded-lg object-cover mb-2 bg-neutral-800"
                    />
                    <p className="truncate text-sm font-bold">{pod.title}</p>
                    <p className="text-xs text-neutral-400">{pod.host}</p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {debouncedQuery && (activeType === 'all' || activeType === 'tracks') && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">Live Online Catalog</h2>
                {isFetchingOnline && (
                  <span className="text-xs text-neutral-400">Searching online...</span>
                )}
              </div>
              {onlineResults && onlineResults.length > 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#121215] p-2">
                  {onlineResults.map((t, idx) => (
                    <TrackRow
                      key={t.id}
                      track={t}
                      index={idx}
                      queueContext={onlineResults}
                      onAddToPlaylist={setPlaylistModalTrack}
                    />
                  ))}
                </div>
              ) : !isFetchingOnline ? (
                <p className="text-xs text-neutral-500">No live online tracks matched this query.</p>
              ) : null}
            </section>
          )}

          {debouncedQuery &&
            results.tracks.length === 0 &&
            (onlineResults?.length ?? 0) === 0 &&
            results.artists.length === 0 &&
            results.albums.length === 0 &&
            results.playlists.length === 0 &&
            results.podcasts.length === 0 && (
              <div className="rounded-xl border border-white/10 bg-[#121215] p-10 text-center text-sm text-neutral-400">
                No results found for &ldquo;{debouncedQuery}&rdquo;. Try another keyword.
              </div>
            )}
        </div>
      ) : null}

      <AddToPlaylistDialog track={playlistTrack} onClose={() => setPlaylistTrack(null)} />
    </div>
  );
}
