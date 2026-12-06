'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Shield, Upload, RefreshCw, Trash2, CheckSquare } from 'lucide-react';
import { apiFetch, apiFetchPaged } from '@/lib/api';
import { Badge, Button, Input, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from '@sonora/ui';

interface AnalyticsOverview {
  metrics: {
    totalUsers: number;
    totalTracks: number;
    totalAlbums: number;
    totalArtists: number;
    totalPlaylists: number;
    activePremiumSubs: number;
    totalRevenueCents: number;
    totalStreams: number;
  };
  topTracks: { id: string; title: string; playCount: number; artist: { name: string } }[];
  uploadJobs: { id: string; status: string; progress: number; errorMsg: string | null; track: { title: string } }[];
}

export default function AdminPage() {
  const queryClient = useQueryClient();
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([]);

  // New Track form state
  const [trackTitle, setTrackTitle] = useState('');
  const [artistId, setArtistId] = useState('');
  const [durationSec, setDurationSec] = useState('180');
  const [mood, setMood] = useState('energetic');
  const [uploadTrackId, setUploadTrackId] = useState('');
  const [newArtistName, setNewArtistName] = useState('');
  const [newGenreName, setNewGenreName] = useState('');

  const { data: overview, isLoading, error } = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: () => apiFetch<AnalyticsOverview>('/api/v1/admin/analytics/overview'),
    retry: false,
  });

  const { data: tracksPage } = useQuery({
    queryKey: ['admin', 'tracks'],
    queryFn: () =>
      apiFetchPaged<{ id: string; title: string; isPublished: boolean; playCount: number; artist: { name: string } }[]>(
        '/api/v1/admin/tracks?limit=50'
      ),
    enabled: Boolean(overview),
  });

  const { data: usersPage } = useQuery({
    queryKey: ['admin', 'users'],
    queryFn: () =>
      apiFetchPaged<{ id: string; name: string; email: string; role: string; isBanned: boolean }[]>(
        '/api/v1/admin/users?limit=50'
      ),
    enabled: Boolean(overview),
  });

  const { data: artistsPage } = useQuery({
    queryKey: ['artists', 'all'],
    queryFn: () => apiFetchPaged<{ id: string; name: string }[]>('/api/v1/artists?limit=50'),
    enabled: Boolean(overview),
  });

  const { data: auditLogs } = useQuery({
    queryKey: ['admin', 'audit-logs'],
    queryFn: () =>
      apiFetch<{ id: string; action: string; entityType: string; createdAt: string; actor: { email: string } }[]>(
        '/api/v1/admin/audit-logs'
      ),
    enabled: Boolean(overview),
  });

  const createArtist = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/admin/artists', {
        method: 'POST',
        body: JSON.stringify({ name: newArtistName, verified: true }),
      }),
    onSuccess: () => {
      setNewArtistName('');
      setStatusMsg('Artist created');
      void queryClient.invalidateQueries({ queryKey: ['artists'] });
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
  });

  const createGenre = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/admin/genres', {
        method: 'POST',
        body: JSON.stringify({ name: newGenreName, colorHex: '#1ed760' }),
      }),
    onSuccess: () => {
      setNewGenreName('');
      setStatusMsg('Genre created');
    },
  });

  const createTrack = useMutation({
    mutationFn: () =>
      apiFetch<{ id: string }>('/api/v1/admin/tracks', {
        method: 'POST',
        body: JSON.stringify({
          title: trackTitle,
          artistId: artistId || artistsPage?.data[0]?.id,
          durationSec: Number(durationSec),
          mood,
        }),
      }),
    onSuccess: (created) => {
      setTrackTitle('');
      setUploadTrackId(created.id);
      setStatusMsg(`Track created (${created.id}). Now upload an audio file for it.`);
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
  });

  const bulkAction = useMutation({
    mutationFn: (action: 'PUBLISH' | 'UNPUBLISH' | 'DELETE') =>
      apiFetch('/api/v1/admin/tracks/bulk', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedTrackIds, action }),
      }),
    onSuccess: () => {
      setSelectedTrackIds([]);
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
  });

  const updateUserRole = useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) =>
      apiFetch(`/api/v1/admin/users/${id}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });

  const toggleBan = useMutation({
    mutationFn: ({ id, isBanned }: { id: string; isBanned: boolean }) =>
      apiFetch(`/api/v1/admin/users/${id}/ban`, {
        method: 'PATCH',
        body: JSON.stringify({ isBanned }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });

  const retryJob = useMutation({
    mutationFn: (jobId: string) => apiFetch(`/api/v1/admin/uploads/${jobId}/retry`, { method: 'POST' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] }),
  });

  const handleAudioUpload = async (file: File) => {
    const targetId = uploadTrackId || tracksPage?.data[0]?.id;
    if (!targetId) {
      setStatusMsg('Select or create a track first');
      return;
    }
    const form = new FormData();
    form.append('file', file);
    await apiFetch(`/api/v1/admin/uploads/audio?trackId=${targetId}`, {
      method: 'POST',
      body: form,
    });
    setStatusMsg('Audio uploaded & transcode job dispatched!');
    void queryClient.invalidateQueries({ queryKey: ['admin'] });
  };

  if (isLoading) return <Skeleton className="h-96 rounded-2xl" />;

  if (error || !overview) {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-8 text-center">
        <Shield className="h-8 w-8 text-red-400 mx-auto mb-2" />
        <h1 className="text-xl font-bold">Admin Access Required</h1>
        <p className="text-sm text-neutral-400 mt-1">
          Sign in with an ADMIN or MODERATOR account (e.g. admin@sonora.local) to manage Sonora.
        </p>
      </div>
    );
  }

  const metricCards = [
    { label: 'Users', value: overview.metrics.totalUsers },
    { label: 'Tracks', value: overview.metrics.totalTracks },
    { label: 'Active Premium', value: overview.metrics.activePremiumSubs },
    { label: 'Revenue (USD)', value: `$${(overview.metrics.totalRevenueCents / 100).toFixed(2)}` },
    { label: 'Total Streams', value: overview.metrics.totalStreams },
    { label: 'Playlists', value: overview.metrics.totalPlaylists },
  ];

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold flex items-center gap-2">
            <Shield className="h-6 w-6 text-[#1ed760]" /> Admin Console
          </h1>
          {statusMsg && <p className="text-xs text-[#1ed760] mt-1">{statusMsg}</p>}
        </div>
      </div>

      {/* Real DB Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {metricCards.map((m) => (
          <div key={m.label} className="rounded-xl border border-white/10 bg-[#121215] p-4">
            <p className="text-xs text-neutral-400">{m.label}</p>
            <p className="text-2xl font-black mt-1">{m.value}</p>
          </div>
        ))}
      </div>

      <Tabs defaultValue="tracks" className="space-y-6">
        <TabsList>
          <TabsTrigger value="tracks">Tracks & Uploads</TabsTrigger>
          <TabsTrigger value="catalog">Artists & Genres</TabsTrigger>
          <TabsTrigger value="users">Users & Roles</TabsTrigger>
          <TabsTrigger value="audit">Audit Logs</TabsTrigger>
        </TabsList>

        <TabsContent value="tracks" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-white/10 bg-[#121215] p-5 space-y-3">
              <h2 className="font-bold">Create Track Metadata</h2>
              <Input
                value={trackTitle}
                onChange={(e) => setTrackTitle(e.target.value)}
                placeholder="Track title"
              />
              <select
                value={artistId}
                onChange={(e) => setArtistId(e.target.value)}
                className="w-full rounded-md border border-white/15 bg-[#1a1a1d] px-3 py-2 text-sm"
              >
                {artistsPage?.data.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="number"
                  value={durationSec}
                  onChange={(e) => setDurationSec(e.target.value)}
                  placeholder="Duration (sec)"
                />
                <Input
                  value={mood}
                  onChange={(e) => setMood(e.target.value)}
                  placeholder="Mood (chill, energetic)"
                />
              </div>
              <Button onClick={() => trackTitle.trim() && createTrack.mutate()}>
                Create Track
              </Button>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#121215] p-5 space-y-3">
              <h2 className="font-bold flex items-center gap-2">
                <Upload className="h-4 w-4 text-[#1ed760]" /> Upload Authorized Audio
              </h2>
              <select
                value={uploadTrackId}
                onChange={(e) => setUploadTrackId(e.target.value)}
                className="w-full rounded-md border border-white/15 bg-[#1a1a1d] px-3 py-2 text-sm"
              >
                <option value="">Select track...</option>
                {tracksPage?.data.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} — {t.artist.name}
                  </option>
                ))}
              </select>
              <input
                type="file"
                accept="audio/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleAudioUpload(f);
                }}
                className="block w-full text-xs text-neutral-300 file:mr-4 file:rounded-full file:border-0 file:bg-[#1ed760] file:px-4 file:py-2 file:text-xs file:font-semibold file:text-black cursor-pointer"
              />
              <div className="space-y-1.5 pt-2">
                <p className="text-xs font-semibold text-neutral-400">Recent Processing Jobs</p>
                {overview.uploadJobs.map((job) => (
                  <div key={job.id} className="flex items-center justify-between text-xs bg-white/5 rounded p-2">
                    <span className="truncate">{job.track.title}</span>
                    <div className="flex items-center gap-2">
                      <Badge variant={job.status === 'FAILED' ? 'danger' : 'accent'}>
                        {job.status} ({job.progress}%)
                      </Badge>
                      {job.status === 'FAILED' && (
                        <button
                          type="button"
                          onClick={() => retryJob.mutate(job.id)}
                          className="p-1 hover:text-white cursor-pointer"
                          title="Retry job"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#121215] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold flex items-center gap-2">
                <CheckSquare className="h-4 w-4 text-[#1ed760]" /> Track Catalog ({tracksPage?.meta.total ?? 0})
              </h2>
              {selectedTrackIds.length > 0 && (
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => bulkAction.mutate('PUBLISH')}>
                    Publish ({selectedTrackIds.length})
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => bulkAction.mutate('UNPUBLISH')}>
                    Unpublish
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => bulkAction.mutate('DELETE')}>
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </Button>
                </div>
              )}
            </div>

            <div className="divide-y divide-white/5">
              {tracksPage?.data.map((t) => (
                <div key={t.id} className="py-2 flex items-center justify-between text-xs">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedTrackIds.includes(t.id)}
                      onChange={(e) =>
                        setSelectedTrackIds((prev) =>
                          e.target.checked ? [...prev, t.id] : prev.filter((x) => x !== t.id)
                        )
                      }
                    />
                    <span className="font-semibold text-sm">{t.title}</span>
                    <span className="text-neutral-400">{t.artist.name}</span>
                  </label>
                  <div className="flex items-center gap-3">
                    <span className="text-neutral-400">{t.playCount.toLocaleString()} plays</span>
                    <Badge variant={t.isPublished ? 'accent' : 'warning'}>
                      {t.isPublished ? 'Published' : 'Draft'}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="catalog" className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-xl border border-white/10 bg-[#121215] p-5 space-y-3">
            <h2 className="font-bold">Create Artist</h2>
            <Input
              value={newArtistName}
              onChange={(e) => setNewArtistName(e.target.value)}
              placeholder="Artist name"
            />
            <Button onClick={() => newArtistName.trim() && createArtist.mutate()}>Add Artist</Button>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#121215] p-5 space-y-3">
            <h2 className="font-bold">Create Genre</h2>
            <Input
              value={newGenreName}
              onChange={(e) => setNewGenreName(e.target.value)}
              placeholder="Genre name"
            />
            <Button onClick={() => newGenreName.trim() && createGenre.mutate()}>Add Genre</Button>
          </div>
        </TabsContent>

        <TabsContent value="users">
          <div className="rounded-xl border border-white/10 bg-[#121215] p-5 divide-y divide-white/5">
            {usersPage?.data.map((u) => (
              <div key={u.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-sm">{u.name}</p>
                  <p className="text-neutral-400">{u.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={u.role}
                    onChange={(e) => updateUserRole.mutate({ id: u.id, role: e.target.value })}
                    className="rounded border border-white/15 bg-[#1a1a1d] px-2 py-1"
                  >
                    <option value="USER">USER</option>
                    <option value="ARTIST">ARTIST</option>
                    <option value="MODERATOR">MODERATOR</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                  <Button
                    size="sm"
                    variant={u.isBanned ? 'secondary' : 'danger'}
                    onClick={() => toggleBan.mutate({ id: u.id, isBanned: !u.isBanned })}
                  >
                    {u.isBanned ? 'Unban' : 'Ban'}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="audit">
          <div className="rounded-xl border border-white/10 bg-[#121215] p-5 divide-y divide-white/5 text-xs">
            {auditLogs?.map((log) => (
              <div key={log.id} className="py-2 flex justify-between gap-4">
                <span>
                  <strong className="text-[#1ed760]">{log.action}</strong> ({log.entityType}) by{' '}
                  {log.actor.email}
                </span>
                <span className="text-neutral-500">{new Date(log.createdAt).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
