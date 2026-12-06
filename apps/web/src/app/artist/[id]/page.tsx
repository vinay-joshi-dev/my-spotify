'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, Radio, CheckCircle2 } from 'lucide-react';
import { apiFetch, resolveAssetUrl } from '@/lib/api';
import { usePlayerStore } from '@/stores/player-store';
import { TrackRow } from '@/components/track-row';
import { AddToPlaylistDialog } from '@/components/add-to-playlist-dialog';
import { Button, Skeleton } from '@sonora/ui';
import type { AlbumSummary, ArtistSummary, TrackSummary } from '@sonora/shared';

interface ArtistDetail extends ArtistSummary {
  bio: string | null;
  followerCount: number;
  isFollowing: boolean;
  albums: AlbumSummary[];
  tracks: TrackSummary[];
  similarArtists: ArtistSummary[];
}

export default function ArtistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const setQueue = usePlayerStore((s) => s.setQueue);
  const [playlistTrack, setPlaylistTrack] = useState<TrackSummary | null>(null);

  const { data: artist, isLoading } = useQuery({
    queryKey: ['artist', id],
    queryFn: () => apiFetch<ArtistDetail>(`/api/v1/artists/${id}`),
  });

  const followMutation = useMutation({
    mutationFn: (following: boolean) =>
      apiFetch(`/api/v1/library/artists/${artist?.id}`, {
        method: following ? 'DELETE' : 'POST',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['artist', id] });
      void queryClient.invalidateQueries({ queryKey: ['library'] });
    },
  });

  if (isLoading || !artist) {
    return <Skeleton className="h-96 rounded-2xl" />;
  }

  return (
    <div className="space-y-8">
      <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-emerald-950/60 via-[#141418] to-[#09090b] p-6 md:p-10 flex flex-col md:flex-row items-center md:items-end gap-6">
        <img
          src={resolveAssetUrl(artist.imageUrl)}
          alt={artist.name}
          className="h-36 w-36 md:h-48 md:w-48 rounded-full object-cover shadow-2xl border border-white/10"
        />
        <div className="space-y-3 text-center md:text-left">
          {artist.verified && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400">
              <CheckCircle2 className="h-4 w-4" /> Verified Artist
            </span>
          )}
          <h1 className="text-3xl md:text-5xl font-black tracking-tight">{artist.name}</h1>
          <p className="text-sm text-neutral-300">
            {artist.monthlyListeners.toLocaleString()} monthly listeners • {artist.followerCount} followers
          </p>
          {artist.bio && <p className="text-xs text-neutral-400 max-w-2xl">{artist.bio}</p>}
          <div className="flex flex-wrap justify-center md:justify-start gap-3 pt-2">
            <Button onClick={() => artist.tracks.length && setQueue(artist.tracks, 0)}>
              <Play className="h-4 w-4 fill-current" /> Play Top Tracks
            </Button>
            <Button
              variant="outline"
              onClick={() => followMutation.mutate(artist.isFollowing)}
            >
              {artist.isFollowing ? 'Following' : 'Follow'}
            </Button>
            <Button
              variant="secondary"
              onClick={async () => {
                const radio = await apiFetch<TrackSummary[]>(
                  `/api/v1/recommendations/radio/artist/${artist.id}`
                );
                if (radio.length) setQueue(radio, 0);
              }}
            >
              <Radio className="h-4 w-4" /> Artist Radio
            </Button>
          </div>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-xl font-bold">Popular Tracks</h2>
        <div className="rounded-xl border border-white/10 bg-[#121215] p-2">
          {artist.tracks.map((t, idx) => (
            <TrackRow
              key={t.id}
              track={t}
              index={idx}
              queueContext={artist.tracks}
              onAddToPlaylist={setPlaylistTrack}
            />
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-bold">Discography</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {artist.albums.map((alb) => (
            <Link
              key={alb.id}
              href={`/album/${alb.id}`}
              className="rounded-xl bg-[#141417] p-3 hover:bg-[#1c1c21] transition border border-white/5"
            >
              <img
                src={resolveAssetUrl(alb.coverUrl)}
                alt={alb.title}
                className="aspect-square w-full rounded-lg object-cover mb-2 bg-neutral-800"
              />
              <p className="truncate text-sm font-bold">{alb.title}</p>
              <p className="text-xs text-neutral-400">
                {new Date(alb.releaseDate).getFullYear()} • {alb.albumType}
              </p>
            </Link>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-bold">Fans Also Like</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
          {artist.similarArtists.map((sim) => (
            <Link
              key={sim.id}
              href={`/artist/${sim.id}`}
              className="rounded-xl bg-[#141417] p-3 hover:bg-[#1c1c21] transition text-center"
            >
              <img
                src={resolveAssetUrl(sim.imageUrl)}
                alt={sim.name}
                className="aspect-square w-full rounded-full object-cover mb-2 bg-neutral-800"
              />
              <p className="truncate text-sm font-bold">{sim.name}</p>
            </Link>
          ))}
        </div>
      </section>

      <AddToPlaylistDialog track={playlistTrack} onClose={() => setPlaylistTrack(null)} />
    </div>
  );
}
