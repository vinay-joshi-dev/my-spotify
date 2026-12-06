'use client';

import { Play, Pause, Heart, ListPlus, Plus } from 'lucide-react';
import Link from 'next/link';
import { formatDuration, type TrackSummary } from '@sonora/shared';
import { usePlayerStore } from '@/stores/player-store';
import { apiFetch, resolveAssetUrl } from '@/lib/api';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

interface TrackRowProps {
  track: TrackSummary;
  index: number;
  queueContext?: TrackSummary[];
  onAddToPlaylist?: (track: TrackSummary) => void;
}

export function TrackRow({ track, index, queueContext, onAddToPlaylist }: TrackRowProps) {
  const queryClient = useQueryClient();
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const addToQueue = usePlayerStore((s) => s.addToQueue);

  const [likedLocal, setLikedLocal] = useState<boolean | null>(null);
  const isCurrent = currentTrack?.id === track.id;
  const isLiked = likedLocal ?? Boolean(track.isLiked);

  const likeMutation = useMutation({
    mutationFn: async (next: boolean) => {
      await apiFetch(`/api/v1/library/liked-tracks/${track.id}`, {
        method: next ? 'POST' : 'DELETE',
      });
      return next;
    },
    onSuccess: (next) => {
      setLikedLocal(next);
      void queryClient.invalidateQueries({ queryKey: ['library'] });
    },
  });

  const handlePlay = () => {
    if (isCurrent) {
      togglePlay();
    } else {
      playTrack(track, queueContext);
    }
  };

  const cover = resolveAssetUrl(track.coverUrl || track.album?.coverUrl);

  return (
    <div
      data-testid={`track-row-${track.id}`}
      className={`group grid grid-cols-[28px_1fr_auto] md:grid-cols-[32px_minmax(0,2fr)_minmax(0,1.2fr)_140px] items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-white/[0.07] ${
        isCurrent ? 'bg-white/[0.08]' : ''
      }`}
    >
      <button
        type="button"
        onClick={handlePlay}
        aria-label={isCurrent && isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
        className="flex h-7 w-7 items-center justify-center text-xs tabular-nums text-neutral-400 cursor-pointer"
      >
        <span className="group-hover:hidden">
          {isCurrent && isPlaying ? (
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#1ed760] animate-pulse" />
          ) : (
            index + 1
          )}
        </span>
        <span className="hidden group-hover:inline-flex text-white">
          {isCurrent && isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="h-4 w-4 fill-current" />
          )}
        </span>
      </button>

      <div className="flex items-center gap-3 min-w-0">
        {cover && (
          <img
            src={cover}
            alt={track.title}
            className="h-10 w-10 rounded object-cover shrink-0"
          />
        )}
        <div className="min-w-0">
          <button
            type="button"
            onClick={handlePlay}
            className={`truncate block text-sm font-medium text-left hover:underline cursor-pointer ${
              isCurrent ? 'text-[#1ed760]' : 'text-white'
            }`}
          >
            {track.title}
          </button>
          <Link
            href={`/artist/${track.artist.id}`}
            className="truncate block text-xs text-neutral-400 hover:text-white hover:underline"
          >
            {track.artist.name}
          </Link>
        </div>
      </div>

      <div className="hidden md:block min-w-0">
        {track.album ? (
          <Link
            href={`/album/${track.album.id}`}
            className="truncate block text-xs text-neutral-400 hover:text-white hover:underline"
          >
            {track.album.title}
          </Link>
        ) : (
          <span className="text-xs text-neutral-500">Single</span>
        )}
      </div>

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => likeMutation.mutate(!isLiked)}
          aria-label="Like track"
          className="p-1 text-neutral-400 hover:text-white cursor-pointer"
        >
          <Heart className={`h-4 w-4 ${isLiked ? 'fill-[#1ed760] text-[#1ed760]' : ''}`} />
        </button>

        <button
          type="button"
          onClick={() => addToQueue(track)}
          title="Add to queue"
          aria-label="Add to queue"
          className="p-1 text-neutral-400 hover:text-white opacity-80 group-hover:opacity-100 cursor-pointer"
        >
          <ListPlus className="h-4 w-4" />
        </button>

        {onAddToPlaylist && (
          <button
            type="button"
            onClick={() => onAddToPlaylist(track)}
            title="Add to playlist"
            aria-label="Add to playlist"
            className="p-1 text-neutral-400 hover:text-white opacity-80 group-hover:opacity-100 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
          </button>
        )}

        <span className="w-10 text-right text-xs tabular-nums text-neutral-400">
          {formatDuration(track.durationSec)}
        </span>
      </div>
    </div>
  );
}
