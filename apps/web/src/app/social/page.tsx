'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Users, Radio, Play } from 'lucide-react';
import { io, type Socket } from 'socket.io-client';
import { apiFetch, API_BASE_URL, resolveAssetUrl } from '@/lib/api';
import { useSession } from '@/lib/auth-client';
import { usePlayerStore } from '@/stores/player-store';
import { Button, Input, Badge } from '@sonora/ui';
import type { TrackSummary } from '@sonora/shared';

interface FriendActivityItem {
  user: { id: string; name: string; username: string | null; image: string | null };
  track: TrackSummary;
  playedAt: string;
}

interface ListeningSessionDto {
  id: string;
  code: string;
  name: string;
  currentTrackId: string | null;
  positionSec: number;
  isPlaying: boolean;
  members: { user: { id: string; name: string } }[];
}

export default function SocialPage() {
  const { data: session } = useSession();
  const playTrack = usePlayerStore((s) => s.playTrack);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const sessionCode = usePlayerStore((s) => s.sessionCode);
  const setSessionCode = usePlayerStore((s) => s.setSessionCode);

  const [sessionName, setSessionName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [activeRoom, setActiveRoom] = useState<ListeningSessionDto | null>(null);
  const [roomLog, setRoomLog] = useState<string[]>([]);
  const socketRef = useRef<Socket | null>(null);

  const { data: friendsActivity } = useQuery({
    queryKey: ['social', 'friends-activity'],
    queryFn: () => apiFetch<FriendActivityItem[]>('/api/v1/social/friends-activity'),
    enabled: Boolean(session?.user),
  });

  useEffect(() => {
    if (!sessionCode) return;
    const wsUrl = process.env.NEXT_PUBLIC_WS_URL || API_BASE_URL;
    const socket = io(`${wsUrl}/realtime`, { withCredentials: true });
    socketRef.current = socket;

    socket.emit('join_session', {
      code: sessionCode,
      userName: session?.user?.name || 'Guest',
    });

    socket.on('session_member_joined', (payload: { userName: string }) => {
      setRoomLog((prev) => [`${payload.userName} joined the listening session`, ...prev].slice(0, 12));
    });

    socket.on(
      'playback_synced',
      async (payload: { trackId: string | null; positionSec: number; isPlaying: boolean; actorName?: string }) => {
        setRoomLog((prev) =>
          [`${payload.actorName || 'Peer'} synced playback (${payload.isPlaying ? 'playing' : 'paused'})`, ...prev].slice(0, 12)
        );
        if (payload.trackId && usePlayerStore.getState().currentTrack?.id !== payload.trackId) {
          const track = await apiFetch<TrackSummary>(`/api/v1/tracks/${payload.trackId}`);
          usePlayerStore.getState().playTrack(track);
        }
        usePlayerStore.getState().setIsPlaying(payload.isPlaying);
        usePlayerStore.getState().requestSeek(payload.positionSec);
      }
    );

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [sessionCode, session?.user?.name]);

  const createSession = useMutation({
    mutationFn: () =>
      apiFetch<ListeningSessionDto>('/api/v1/social/sessions', {
        method: 'POST',
        body: JSON.stringify({
          name: sessionName.trim() || 'Shared Jam',
          trackId: currentTrack?.id,
        }),
      }),
    onSuccess: (created) => {
      setActiveRoom(created);
      setSessionCode(created.code);
      setSessionName('');
    },
  });

  const joinSession = useMutation({
    mutationFn: (code: string) =>
      apiFetch<ListeningSessionDto>(`/api/v1/social/sessions/${code.trim().toUpperCase()}`),
    onSuccess: (joined) => {
      setActiveRoom(joined);
      setSessionCode(joined.code);
      setJoinCode('');
    },
  });

  const broadcastSync = () => {
    if (!socketRef.current || !sessionCode) return;
    socketRef.current.emit('sync_playback', {
      code: sessionCode,
      trackId: currentTrack?.id ?? null,
      positionSec: currentTime,
      isPlaying,
      actorName: session?.user?.name,
    });
  };

  if (!session?.user) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#121215] p-10 text-center space-y-4 max-w-lg mx-auto my-12">
        <h1 className="text-2xl font-bold">Listen Together</h1>
        <p className="text-sm text-neutral-400">
          Log in to see friends&apos; listening activity and host real-time listening sessions.
        </p>
        <Link href="/auth/login">
          <Button>Log In</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold flex items-center gap-2.5">
          <Users className="h-6 w-6 text-[#1ed760]" /> Listen Together & Friends Activity
        </h1>
        <p className="text-sm text-neutral-400">
          Host synchronized WebSocket listening sessions and see what friends are playing
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Shared Listening Session */}
        <section className="rounded-2xl border border-white/10 bg-[#121215] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Radio className="h-4 w-4 text-[#1ed760]" /> Live Listening Session
            </h2>
            {sessionCode && <Badge variant="accent">Code: {sessionCode}</Badge>}
          </div>

          {!sessionCode ? (
            <div className="space-y-4">
              <div className="flex gap-2">
                <Input
                  value={sessionName}
                  onChange={(e) => setSessionName(e.target.value)}
                  placeholder="Session title (e.g. Friday Synth Jam)"
                />
                <Button onClick={() => createSession.mutate()} disabled={createSession.isPending}>
                  Start
                </Button>
              </div>
              <div className="flex gap-2">
                <Input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="Enter 6-char session code"
                />
                <Button
                  variant="secondary"
                  onClick={() => joinCode.trim() && joinSession.mutate(joinCode)}
                >
                  Join
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-neutral-300">
                Room <span className="font-bold text-white">{activeRoom?.name || sessionCode}</span> is active.
                Share code <span className="font-mono font-bold text-[#1ed760]">{sessionCode}</span> with friends.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={broadcastSync}>Sync My Playback Now</Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setSessionCode(null);
                    setActiveRoom(null);
                    setRoomLog([]);
                  }}
                >
                  Leave Session
                </Button>
              </div>
              {roomLog.length > 0 && (
                <div className="rounded-lg bg-white/5 p-3 space-y-1 text-xs text-neutral-300 max-h-40 overflow-y-auto">
                  {roomLog.map((entry, idx) => (
                    <p key={idx}>{entry}</p>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Friends Activity */}
        <section className="rounded-2xl border border-white/10 bg-[#121215] p-6 space-y-4">
          <h2 className="text-lg font-bold">Friends Activity</h2>
          {friendsActivity?.length ? (
            <div className="space-y-3">
              {friendsActivity.map((item) => (
                <div
                  key={`${item.user.id}-${item.track.id}`}
                  className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.04] p-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={resolveAssetUrl(item.track.coverUrl || item.track.album?.coverUrl)}
                      alt={item.track.title}
                      className="h-11 w-11 rounded object-cover"
                    />
                    <div className="min-w-0">
                      <Link href={`/profile?id=${item.user.id}`} className="text-xs font-bold text-neutral-300 hover:underline">
                        {item.user.name}
                      </Link>
                      <p className="truncate text-sm font-semibold">{item.track.title}</p>
                      <p className="truncate text-xs text-neutral-400">{item.track.artist.name}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => playTrack(item.track)}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-[#1ed760] hover:text-black transition cursor-pointer"
                    aria-label={`Play ${item.track.title}`}
                  >
                    <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-neutral-400">
              No recent activity from followed friends yet.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
