'use client';

import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, Share2, Trash2, ArrowUp, ArrowDown, Globe, Lock, Users, Upload } from 'lucide-react';
import { io } from 'socket.io-client';
import { apiFetch, API_BASE_URL, resolveAssetUrl } from '@/lib/api';
import { usePlayerStore } from '@/stores/player-store';
import { TrackRow } from '@/components/track-row';
import { Badge, Button, Input, Skeleton } from '@sonora/ui';
import type { TrackSummary } from '@sonora/shared';

interface PlaylistDetail {
  id: string;
  name: string;
  description: string | null;
  coverUrl: string | null;
  isPublic: boolean;
  isCollaborative: boolean;
  version: number;
  shareCode: string;
  followerCount: number;
  isFollowing: boolean;
  canEdit: boolean;
  owner: { id: string; name: string; username: string | null };
  tracks: TrackSummary[];
}

export default function PlaylistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const queryClient = useQueryClient();
  const setQueue = usePlayerStore((s) => s.setQueue);

  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [descInput, setDescInput] = useState('');
  const [copied, setCopied] = useState(false);

  const { data: playlist, isLoading } = useQuery({
    queryKey: ['playlist', id],
    queryFn: () => apiFetch<PlaylistDetail>(`/api/v1/playlists/${id}`),
  });

  // Real-time collaborative playlist sync via Socket.IO
  useEffect(() => {
    if (!playlist?.id) return;
    const wsUrl = process.env.NEXT_PUBLIC_WS_URL || API_BASE_URL;
    const socket = io(`${wsUrl}/realtime`, { withCredentials: true });
    socket.emit('join_playlist', { playlistId: playlist.id });
    socket.on('playlist_sync', () => {
      void queryClient.invalidateQueries({ queryKey: ['playlist', id] });
    });
    return () => {
      socket.disconnect();
    };
  }, [playlist?.id, id, queryClient]);

  const updateMeta = useMutation({
    mutationFn: (payload: { name?: string; description?: string; isPublic?: boolean; isCollaborative?: boolean }) =>
      apiFetch(`/api/v1/playlists/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...payload, expectedVersion: playlist?.version }),
      }),
    onSuccess: () => {
      setEditing(false);
      void queryClient.invalidateQueries({ queryKey: ['playlist', id] });
      void queryClient.invalidateQueries({ queryKey: ['library'] });
    },
  });

  const removeTrack = useMutation({
    mutationFn: (trackId: string) =>
      apiFetch(`/api/v1/playlists/${id}/tracks/${trackId}`, { method: 'DELETE' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['playlist', id] }),
  });

  const reorderTracks = useMutation({
    mutationFn: (trackIds: string[]) =>
      apiFetch(`/api/v1/playlists/${id}/tracks/reorder`, {
        method: 'PATCH',
        body: JSON.stringify({ trackIds, expectedVersion: playlist?.version }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['playlist', id] }),
  });

  const deletePlaylist = useMutation({
    mutationFn: () => apiFetch(`/api/v1/playlists/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['library'] });
      router.push('/library');
    },
  });

  const followMutation = useMutation({
    mutationFn: (following: boolean) =>
      apiFetch(`/api/v1/playlists/${id}/follow`, {
        method: following ? 'DELETE' : 'POST',
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['playlist', id] }),
  });

  const handleUploadCover = async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    await apiFetch(`/api/v1/playlists/${id}/cover`, { method: 'POST', body: form });
    void queryClient.invalidateQueries({ queryKey: ['playlist', id] });
  };

  const moveTrack = (idx: number, delta: -1 | 1) => {
    if (!playlist) return;
    const ids = playlist.tracks.map((t) => t.id);
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= ids.length) return;
    const [moved] = ids.splice(idx, 1);
    if (moved) ids.splice(targetIdx, 0, moved);
    reorderTracks.mutate(ids);
  };

  if (isLoading || !playlist) {
    return <Skeleton className="h-96 rounded-2xl" />;
  }

  return (
    <div className="space-y-8">
      <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-purple-950/60 via-[#141418] to-[#09090b] p-6 md:p-10 flex flex-col md:flex-row items-center md:items-end gap-6">
        <div className="relative group h-44 w-44 md:h-52 md:w-52 shrink-0 overflow-hidden rounded-xl bg-neutral-800 shadow-2xl border border-white/10">
          {playlist.coverUrl ? (
            <img src={resolveAssetUrl(playlist.coverUrl)} alt={playlist.name} className="h-full w-full object-cover" />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-purple-700 to-zinc-900" />
          )}
          {playlist.canEdit && (
            <label className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition flex flex-col items-center justify-center text-xs font-semibold cursor-pointer gap-1">
              <Upload className="h-5 w-5" />
              <span>Change Cover</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUploadCover(f);
                }}
              />
            </label>
          )}
        </div>

        <div className="flex-1 space-y-2 text-center md:text-left">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
            <Badge>{playlist.isPublic ? 'Public Playlist' : 'Private Playlist'}</Badge>
            {playlist.isCollaborative && <Badge variant="accent">Collaborative</Badge>}
          </div>

          {editing ? (
            <div className="space-y-2 max-w-md pt-2">
              <Input
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Playlist name"
              />
              <Input
                value={descInput}
                onChange={(e) => setDescInput(e.target.value)}
                placeholder="Description"
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={() => updateMeta.mutate({ name: nameInput, description: descInput })}
                >
                  Save
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <>
              <h1 className="text-3xl md:text-5xl font-black tracking-tight">{playlist.name}</h1>
              {playlist.description && (
                <p className="text-sm text-neutral-300">{playlist.description}</p>
              )}
              <p className="text-xs text-neutral-400">
                Created by {playlist.owner.name} • {playlist.tracks.length} songs • {playlist.followerCount} followers
              </p>
            </>
          )}

          <div className="flex flex-wrap justify-center md:justify-start gap-2.5 pt-3">
            <Button onClick={() => playlist.tracks.length && setQueue(playlist.tracks, 0)}>
              <Play className="h-4 w-4 fill-current" /> Play
            </Button>

            <Button
              variant="outline"
              onClick={() => {
                void navigator.clipboard.writeText(`${window.location.origin}/playlist/${playlist.shareCode}`);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
            >
              <Share2 className="h-4 w-4" /> {copied ? 'Link Copied' : 'Share'}
            </Button>

            {!playlist.canEdit && (
              <Button variant="secondary" onClick={() => followMutation.mutate(playlist.isFollowing)}>
                {playlist.isFollowing ? 'Following' : 'Follow Playlist'}
              </Button>
            )}

            {playlist.canEdit && (
              <>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setNameInput(playlist.name);
                    setDescInput(playlist.description || '');
                    setEditing(!editing);
                  }}
                >
                  Edit Details
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => updateMeta.mutate({ isPublic: !playlist.isPublic })}
                >
                  {playlist.isPublic ? <Globe className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                  {playlist.isPublic ? 'Make Private' : 'Make Public'}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => updateMeta.mutate({ isCollaborative: !playlist.isCollaborative })}
                >
                  <Users className="h-4 w-4" />
                  {playlist.isCollaborative ? 'Disable Collab' : 'Enable Collab'}
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => deletePlaylist.mutate()}
                >
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#121215] p-2 space-y-1">
        {playlist.tracks.length === 0 ? (
          <p className="p-8 text-center text-sm text-neutral-400">
            This playlist has no tracks yet. Add songs using the + icon on any track.
          </p>
        ) : (
          playlist.tracks.map((t, idx) => (
            <div key={t.id} className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <TrackRow track={t} index={idx} queueContext={playlist.tracks} />
              </div>
              {playlist.canEdit && (
                <div className="flex items-center gap-1 pr-2">
                  <button
                    type="button"
                    onClick={() => moveTrack(idx, -1)}
                    disabled={idx === 0}
                    className="p-1 text-neutral-400 hover:text-white disabled:opacity-30 cursor-pointer"
                    aria-label="Move track up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveTrack(idx, 1)}
                    disabled={idx === playlist.tracks.length - 1}
                    className="p-1 text-neutral-400 hover:text-white disabled:opacity-30 cursor-pointer"
                    aria-label="Move track down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeTrack.mutate(t.id)}
                    className="p-1 text-neutral-400 hover:text-red-400 cursor-pointer"
                    aria-label="Remove track"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
