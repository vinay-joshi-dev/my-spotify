'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogTitle, Button } from '@sonora/ui';
import { apiFetch, resolveAssetUrl } from '@/lib/api';
import type { PlaylistSummary, TrackSummary } from '@sonora/shared';

interface Props {
  track: TrackSummary | null;
  onClose: () => void;
}

export function AddToPlaylistDialog({ track, onClose }: Props) {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data: library } = useQuery({
    queryKey: ['library', 'overview'],
    queryFn: () => apiFetch<{ playlists: PlaylistSummary[] }>('/api/v1/library/overview'),
    enabled: Boolean(track),
  });

  const addMutation = useMutation({
    mutationFn: async (playlistId: string) => {
      if (!track) return;
      await apiFetch(`/api/v1/playlists/${playlistId}/tracks`, {
        method: 'POST',
        body: JSON.stringify({ trackId: track.id }),
      });
    },
    onSuccess: () => {
      setFeedback('Added to playlist');
      void queryClient.invalidateQueries({ queryKey: ['library'] });
      void queryClient.invalidateQueries({ queryKey: ['playlist'] });
      setTimeout(() => {
        setFeedback(null);
        onClose();
      }, 600);
    },
    onError: (err) => {
      setFeedback(err instanceof Error ? err.message : 'Could not add track');
    },
  });

  return (
    <Dialog open={Boolean(track)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogTitle>Add &ldquo;{track?.title}&rdquo; to Playlist</DialogTitle>
        <div className="mt-4 space-y-2 max-h-72 overflow-y-auto">
          {library?.playlists.length ? (
            library.playlists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                onClick={() => addMutation.mutate(pl.id)}
                disabled={addMutation.isPending}
                className="flex w-full items-center gap-3 rounded-lg p-2 hover:bg-white/10 text-left cursor-pointer"
              >
                <img
                  src={resolveAssetUrl(pl.coverUrl)}
                  alt={pl.name}
                  className="h-10 w-10 rounded object-cover bg-neutral-800"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{pl.name}</p>
                  <p className="text-xs text-neutral-400">{pl.trackCount} tracks</p>
                </div>
              </button>
            ))
          ) : (
            <p className="text-sm text-neutral-400 py-4">
              Sign in and create a playlist from the sidebar first.
            </p>
          )}
        </div>
        {feedback && <p className="mt-3 text-xs font-medium text-[#1ed760]">{feedback}</p>}
        <div className="mt-4 flex justify-end">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
