'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Tabs, TabsContent, TabsList, TabsTrigger, Button, Skeleton } from '@sonora/ui';
import { apiFetch, resolveAssetUrl } from '@/lib/api';
import { useSession } from '@/lib/auth-client';
import { TrackRow } from '@/components/track-row';
import { AddToPlaylistDialog } from '@/components/add-to-playlist-dialog';
import type { AlbumSummary, ArtistSummary, PlaylistSummary, TrackSummary } from '@sonora/shared';

interface LibraryOverview {
  likedCount: number;
  downloadCount: number;
  playlists: PlaylistSummary[];
  savedAlbums: AlbumSummary[];
  followedArtists: ArtistSummary[];
}

export default function LibraryPage() {
  const { data: session, isPending } = useSession();
  const [playlistTrack, setPlaylistTrack] = useState<TrackSummary | null>(null);

  const { data: overview, isLoading } = useQuery({
    queryKey: ['library', 'overview'],
    queryFn: () => apiFetch<LibraryOverview>('/api/v1/library/overview'),
    enabled: Boolean(session?.user),
  });

  const { data: likedTracks } = useQuery({
    queryKey: ['library', 'liked-tracks'],
    queryFn: () => apiFetch<TrackSummary[]>('/api/v1/library/liked-tracks'),
    enabled: Boolean(session?.user),
  });

  const { data: recentlyPlayed } = useQuery({
    queryKey: ['library', 'recently-played'],
    queryFn: () => apiFetch<TrackSummary[]>('/api/v1/library/recently-played'),
    enabled: Boolean(session?.user),
  });

  if (!isPending && !session?.user) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#121215] p-10 text-center space-y-4 max-w-lg mx-auto my-12">
        <h1 className="text-2xl font-bold">Your Library Awaits</h1>
        <p className="text-sm text-neutral-400">
          Log in to save songs, follow artists, and build collaborative playlists.
        </p>
        <Link href="/auth/login">
          <Button>Log In</Button>
        </Link>
      </div>
    );
  }

  if (isLoading || !overview) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold">Your Library</h1>
        <p className="text-sm text-neutral-400">
          {overview.playlists.length} playlists • {overview.likedCount} liked songs • {overview.savedAlbums.length} saved albums
        </p>
      </div>

      <Tabs defaultValue="playlists" className="space-y-6">
        <TabsList>
          <TabsTrigger value="playlists">Playlists</TabsTrigger>
          <TabsTrigger value="liked">Liked Songs</TabsTrigger>
          <TabsTrigger value="albums">Albums</TabsTrigger>
          <TabsTrigger value="artists">Artists</TabsTrigger>
          <TabsTrigger value="recent">Recently Played</TabsTrigger>
        </TabsList>

        <TabsContent value="playlists">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {overview.playlists.map((pl) => (
              <Link
                key={pl.id}
                href={`/playlist/${pl.id}`}
                className="rounded-xl bg-[#141417] p-3.5 hover:bg-[#1c1c21] transition border border-white/5"
              >
                <img
                  src={resolveAssetUrl(pl.coverUrl)}
                  alt={pl.name}
                  className="aspect-square w-full rounded-lg object-cover mb-2.5 bg-neutral-800"
                />
                <p className="truncate font-bold text-sm">{pl.name}</p>
                <p className="text-xs text-neutral-400">{pl.trackCount} tracks</p>
              </Link>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="liked">
          <div className="rounded-xl border border-white/10 bg-[#121215] p-2">
            {likedTracks?.length ? (
              likedTracks.map((t, idx) => (
                <TrackRow
                  key={t.id}
                  track={t}
                  index={idx}
                  queueContext={likedTracks}
                  onAddToPlaylist={setPlaylistTrack}
                />
              ))
            ) : (
              <p className="p-8 text-center text-sm text-neutral-400">
                No liked songs yet. Tap the heart icon on any track!
              </p>
            )}
          </div>
        </TabsContent>

        <TabsContent value="albums">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {overview.savedAlbums.map((alb) => (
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
                <p className="truncate text-xs text-neutral-400">{alb.artist.name}</p>
              </Link>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="artists">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
            {overview.followedArtists.map((artist) => (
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
              </Link>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="recent">
          <div className="rounded-xl border border-white/10 bg-[#121215] p-2">
            {recentlyPlayed?.length ? (
              recentlyPlayed.map((t, idx) => (
                <TrackRow
                  key={t.id}
                  track={t}
                  index={idx}
                  queueContext={recentlyPlayed}
                  onAddToPlaylist={setPlaylistTrack}
                />
              ))
            ) : (
              <p className="p-8 text-center text-sm text-neutral-400">
                Play a track to start building your listening history.
              </p>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <AddToPlaylistDialog track={playlistTrack} onClose={() => setPlaylistTrack(null)} />
    </div>
  );
}
