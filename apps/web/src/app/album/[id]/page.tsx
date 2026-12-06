'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, Bookmark } from 'lucide-react';
import { apiFetch, resolveAssetUrl } from '@/lib/api';
import { usePlayerStore } from '@/stores/player-store';
import { TrackRow } from '@/components/track-row';
import { AddToPlaylistDialog } from '@/components/add-to-playlist-dialog';
import { Button, Skeleton } from '@sonora/ui';
import type { AlbumSummary, TrackSummary } from '@sonora/shared';

interface AlbumDetail extends AlbumSummary {
  label: string | null;
  isSaved: boolean;
  tracks: TrackSummary[];
}

export default function AlbumPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const setQueue = usePlayerStore((s) => s.setQueue);
  const [playlistTrack, setPlaylistTrack] = useState<TrackSummary | null>(null);

  const { data: album, isLoading } = useQuery({
    queryKey: ['album', id],
    queryFn: () => apiFetch<AlbumDetail>(`/api/v1/albums/${id}`),
  });

  const saveMutation = useMutation({
    mutationFn: (saved: boolean) =>
      apiFetch(`/api/v1/library/albums/${album?.id}`, {
        method: saved ? 'DELETE' : 'POST',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['album', id] });
      void queryClient.invalidateQueries({ queryKey: ['library'] });
    },
  });

  if (isLoading || !album) {
    return <Skeleton className="h-96 rounded-2xl" />;
  }

  return (
    <div className="space-y-8">
      <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-indigo-950/60 via-[#141418] to-[#09090b] p-6 md:p-10 flex flex-col md:flex-row items-center md:items-end gap-6">
        <img
          src={resolveAssetUrl(album.coverUrl)}
          alt={album.title}
          className="h-44 w-44 md:h-52 md:w-52 rounded-xl object-cover shadow-2xl border border-white/10"
        />
        <div className="space-y-2 text-center md:text-left">
          <p className="text-xs font-bold uppercase tracking-widest text-neutral-300">
            {album.albumType}
          </p>
          <h1 className="text-3xl md:text-5xl font-black tracking-tight">{album.title}</h1>
          <p className="text-sm text-neutral-300">
            <Link href={`/artist/${album.artist.id}`} className="font-semibold hover:underline">
              {album.artist.name}
            </Link>{' '}
            • {new Date(album.releaseDate).getFullYear()} • {album.tracks.length} songs
          </p>
          <div className="flex flex-wrap justify-center md:justify-start gap-3 pt-3">
            <Button onClick={() => album.tracks.length && setQueue(album.tracks, 0)}>
              <Play className="h-4 w-4 fill-current" /> Play Album
            </Button>
            <Button variant="outline" onClick={() => saveMutation.mutate(album.isSaved)}>
              <Bookmark className={`h-4 w-4 ${album.isSaved ? 'fill-[#1ed760] text-[#1ed760]' : ''}`} />
              {album.isSaved ? 'Saved' : 'Save Album'}
            </Button>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#121215] p-2">
        {album.tracks.map((t, idx) => (
          <TrackRow
            key={t.id}
            track={t}
            index={idx}
            queueContext={album.tracks}
            onAddToPlaylist={setPlaylistTrack}
          />
        ))}
      </div>

      <AddToPlaylistDialog track={playlistTrack} onClose={() => setPlaylistTrack(null)} />
    </div>
  );
}
