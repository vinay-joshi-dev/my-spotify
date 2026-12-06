'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { Upload, Crown } from 'lucide-react';
import { apiFetch, resolveAssetUrl } from '@/lib/api';
import { useSession } from '@/lib/auth-client';
import { usePlayerStore } from '@/stores/player-store';
import { Badge, Button, Skeleton } from '@sonora/ui';
import type { TrackSummary } from '@sonora/shared';

interface UserProfileResponse {
  id: string;
  name: string;
  email: string;
  username: string | null;
  image: string | null;
  bio: string | null;
  role: string;
  entitlements: { tier: string; isPremium: boolean };
  stats: { playlists: number; likedTracks: number; follows: number; followers: number };
}

interface AnalyticsMe {
  last30DaysStreams: number;
  last30DaysMinutes: number;
  topTracks: { track: TrackSummary; plays: number }[];
}

export default function ProfilePage() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const playTrack = usePlayerStore((s) => s.playTrack);

  const { data: profile, isLoading } = useQuery({
    queryKey: ['users', 'me'],
    queryFn: () => apiFetch<UserProfileResponse>('/api/v1/users/me'),
    enabled: Boolean(session?.user),
  });

  const { data: stats } = useQuery({
    queryKey: ['analytics', 'me'],
    queryFn: () => apiFetch<AnalyticsMe>('/api/v1/analytics/me'),
    enabled: Boolean(session?.user),
  });

  if (!session?.user) {
    return (
      <div className="p-8 text-center">
        <Link href="/auth/login">
          <Button>Log in to view profile</Button>
        </Link>
      </div>
    );
  }

  if (isLoading || !profile) return <Skeleton className="h-80 rounded-2xl" />;

  const handleAvatarUpload = async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    await apiFetch('/api/v1/users/me/avatar', { method: 'POST', body: form });
    void queryClient.invalidateQueries({ queryKey: ['users', 'me'] });
  };

  return (
    <div className="space-y-8">
      <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-neutral-800/60 via-[#141418] to-[#09090b] p-6 md:p-10 flex flex-col md:flex-row items-center gap-6">
        <div className="relative group h-36 w-36 rounded-full overflow-hidden bg-neutral-800 border border-white/10 shrink-0 flex items-center justify-center text-4xl font-black">
          {profile.image ? (
            <img src={resolveAssetUrl(profile.image)} alt={profile.name} className="h-full w-full object-cover" />
          ) : (
            <span>{profile.name[0]?.toUpperCase()}</span>
          )}
          <label className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition flex flex-col items-center justify-center text-xs cursor-pointer gap-1">
            <Upload className="h-4 w-4" />
            <span>Upload</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleAvatarUpload(f);
              }}
            />
          </label>
        </div>

        <div className="space-y-2 text-center md:text-left">
          <div className="flex flex-wrap justify-center md:justify-start items-center gap-2">
            <Badge>{profile.role}</Badge>
            {profile.entitlements.isPremium && (
              <Badge variant="accent" className="gap-1">
                <Crown className="h-3 w-3" /> {profile.entitlements.tier}
              </Badge>
            )}
          </div>
          <h1 className="text-3xl md:text-5xl font-black">{profile.name}</h1>
          {profile.bio && <p className="text-sm text-neutral-300">{profile.bio}</p>}
          <p className="text-xs text-neutral-400">
            {profile.stats.playlists} Playlists • {profile.stats.likedTracks} Liked Songs •{' '}
            {profile.stats.followers} Followers • {profile.stats.follows} Following
          </p>
        </div>
      </div>

      {stats && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold">Your Listening Snapshot (Last 30 Days)</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="rounded-xl border border-white/10 bg-[#121215] p-4">
              <p className="text-xs text-neutral-400">Total Streams</p>
              <p className="text-2xl font-extrabold mt-1">{stats.last30DaysStreams}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#121215] p-4">
              <p className="text-xs text-neutral-400">Minutes Listened</p>
              <p className="text-2xl font-extrabold mt-1">{stats.last30DaysMinutes}</p>
            </div>
          </div>

          {stats.topTracks.length > 0 && (
            <div className="rounded-xl border border-white/10 bg-[#121215] p-4 space-y-2">
              <p className="text-sm font-bold mb-2">Most Played Tracks</p>
              {stats.topTracks.map((item, idx) => (
                <button
                  key={item.track.id}
                  type="button"
                  onClick={() => playTrack(item.track)}
                  className="flex w-full items-center justify-between rounded-lg p-2 hover:bg-white/5 text-left cursor-pointer"
                >
                  <span className="text-sm font-medium">
                    {idx + 1}. {item.track.title} —{' '}
                    <span className="text-neutral-400">{item.track.artist.name}</span>
                  </span>
                  <span className="text-xs text-neutral-400">{item.plays} plays</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
