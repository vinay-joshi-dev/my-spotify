'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Home,
  Search,
  Library,
  Plus,
  Heart,
  Radio,
  Shield,
  Settings,
  Bell,
  Users,
  LogOut,
  Disc3,
  Crown,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch, resolveAssetUrl } from '@/lib/api';
import { signOut, useSession } from '@/lib/auth-client';
import { PlayerBar } from './player-bar';
import { PlayerPanels } from './player-panels';
import { Badge, Button, Dialog, DialogContent, DialogTitle, Input } from '@sonora/ui';
import type { PlaylistSummary, UserRole } from '@sonora/shared';
import { useState } from 'react';

interface UserMeResponse {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: UserRole;
  entitlements: {
    tier: string;
    isPremium: boolean;
  };
}

interface LibraryOverview {
  likedCount: number;
  playlists: PlaylistSummary[];
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: session } = useSession();

  const [createOpen, setCreateOpen] = useState(false);
  const [playlistName, setPlaylistName] = useState('');
  const [playlistDesc, setPlaylistDesc] = useState('');

  const { data: me } = useQuery({
    queryKey: ['users', 'me'],
    queryFn: () => apiFetch<UserMeResponse>('/api/v1/users/me'),
    enabled: Boolean(session?.user),
    retry: false,
  });

  const { data: library } = useQuery({
    queryKey: ['library', 'overview'],
    queryFn: () => apiFetch<LibraryOverview>('/api/v1/library/overview'),
    enabled: Boolean(session?.user),
    retry: false,
  });

  const { data: notifications } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiFetch<{ items: { id: string }[]; unreadCount: number }>('/api/v1/notifications'),
    enabled: Boolean(session?.user),
    retry: false,
  });

  const createPlaylist = useMutation({
    mutationFn: () =>
      apiFetch<PlaylistSummary>('/api/v1/playlists', {
        method: 'POST',
        body: JSON.stringify({
          name: playlistName.trim(),
          description: playlistDesc.trim() || undefined,
          isPublic: true,
        }),
      }),
    onSuccess: (created) => {
      setCreateOpen(false);
      setPlaylistName('');
      setPlaylistDesc('');
      void queryClient.invalidateQueries({ queryKey: ['library'] });
      router.push(`/playlist/${created.id}`);
    },
  });

  const navItems = [
    { href: '/', label: 'Home', icon: Home },
    { href: '/search', label: 'Search', icon: Search },
    { href: '/library', label: 'Your Library', icon: Library },
    { href: '/social', label: 'Listen Together', icon: Users },
    { href: '/podcasts', label: 'Podcasts', icon: Radio },
  ];

  const isAuthPage = pathname.startsWith('/auth');
  if (isAuthPage) {
    return <main className="min-h-screen bg-[#09090b] text-white">{children}</main>;
  }

  return (
    <div className="min-h-screen bg-[#09090b] text-white flex flex-col">
      <div className="flex flex-1 min-h-0">
        {/* Desktop Left Sidebar */}
        <aside className="hidden md:flex w-64 lg:w-72 shrink-0 flex-col gap-2 p-2 pb-24">
          <div className="rounded-xl bg-[#121214] p-4 space-y-4">
            <Link href="/" className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1ed760] text-black">
                <Disc3 className="h-5 w-5" />
              </div>
              <span>Sonora</span>
            </Link>

            <nav className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                      active
                        ? 'bg-white/10 text-white'
                        : 'text-neutral-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}

              {me && (me.role === 'ADMIN' || me.role === 'MODERATOR') && (
                <Link
                  href="/admin"
                  className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                    pathname.startsWith('/admin')
                      ? 'bg-[#1ed760]/15 text-[#1ed760]'
                      : 'text-neutral-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Shield className="h-5 w-5" />
                  <span>Admin Console</span>
                </Link>
              )}
            </nav>
          </div>

          <div className="flex-1 rounded-xl bg-[#121214] p-3 flex flex-col min-h-0 overflow-hidden">
            <div className="flex items-center justify-between px-2 pb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">
                Playlists
              </span>
              {session?.user && (
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  aria-label="Create playlist"
                  className="rounded-full p-1 text-neutral-400 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto space-y-1">
              {session?.user && (
                <Link
                  href="/library?tab=liked"
                  className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-white/5"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-gradient-to-br from-indigo-600 to-emerald-400">
                    <Heart className="h-4 w-4 fill-white text-white" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-white">Liked Songs</p>
                    <p className="text-xs text-neutral-400">{library?.likedCount ?? 0} songs</p>
                  </div>
                </Link>
              )}

              {library?.playlists.map((pl) => (
                <Link
                  key={pl.id}
                  href={`/playlist/${pl.id}`}
                  className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-white/5"
                >
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded bg-neutral-800">
                    {pl.coverUrl ? (
                      <img src={resolveAssetUrl(pl.coverUrl)} alt={pl.name} className="h-full w-full object-cover" />
                    ) : (
                      <div className="h-full w-full bg-gradient-to-br from-neutral-700 to-neutral-900" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-white">{pl.name}</p>
                    <p className="truncate text-xs text-neutral-400">
                      Playlist • {pl.trackCount} tracks
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 min-w-0 flex flex-col pb-32 md:pb-24">
          <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-white/5 bg-[#09090b]/85 backdrop-blur-md px-4 md:px-8 py-3">
            <div className="flex items-center gap-3">
              <Link href="/" className="md:hidden flex items-center gap-2 font-bold">
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1ed760] text-black">
                  <Disc3 className="h-4 w-4" />
                </div>
                <span>Sonora</span>
              </Link>
              <Link
                href="/search"
                className="hidden sm:flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-xs text-neutral-300 hover:bg-white/15"
              >
                <Search className="h-3.5 w-3.5" />
                <span>Search songs, artists, albums...</span>
              </Link>
            </div>

            <div className="flex items-center gap-2.5">
              {session?.user ? (
                <>
                  {me?.entitlements.isPremium ? (
                    <Badge variant="accent" className="hidden sm:inline-flex gap-1">
                      <Crown className="h-3 w-3" /> Premium
                    </Badge>
                  ) : (
                    <Link href="/settings#subscription">
                      <Button variant="outline" size="sm" className="hidden sm:inline-flex">
                        Upgrade to Premium
                      </Button>
                    </Link>
                  )}

                  <Link
                    href="/settings#notifications"
                    className="relative rounded-full bg-white/5 p-2 text-neutral-300 hover:bg-white/10 hover:text-white"
                    aria-label="Notifications"
                  >
                    <Bell className="h-4 w-4" />
                    {(notifications?.unreadCount ?? 0) > 0 && (
                      <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#1ed760]" />
                    )}
                  </Link>

                  <Link
                    href="/profile"
                    className="flex items-center gap-2 rounded-full bg-white/10 pl-1.5 pr-3 py-1 text-xs font-semibold hover:bg-white/15"
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1ed760] text-black font-bold">
                      {(session.user.name || 'U')[0]?.toUpperCase()}
                    </span>
                    <span className="hidden sm:inline max-w-[110px] truncate">{session.user.name}</span>
                  </Link>

                  <Link
                    href="/settings"
                    className="rounded-full bg-white/5 p-2 text-neutral-300 hover:bg-white/10 hover:text-white"
                    aria-label="Settings"
                  >
                    <Settings className="h-4 w-4" />
                  </Link>

                  <button
                    type="button"
                    onClick={async () => {
                      await signOut();
                      void queryClient.clear();
                      router.push('/auth/login');
                    }}
                    className="rounded-full bg-white/5 p-2 text-neutral-300 hover:bg-white/10 hover:text-white cursor-pointer"
                    aria-label="Log out"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <div className="flex items-center gap-2">
                  <Link href="/auth/register">
                    <Button variant="ghost" size="sm">
                      Sign up
                    </Button>
                  </Link>
                  <Link href="/auth/login">
                    <Button variant="primary" size="sm">
                      Log in
                    </Button>
                  </Link>
                </div>
              )}
            </div>
          </header>

          <main className="flex-1 px-4 md:px-8 py-6">{children}</main>
        </div>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 flex md:hidden h-14 items-center justify-around border-t border-white/10 bg-[#0b0b0d]">
        {navItems.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-[#1ed760]' : 'text-neutral-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.label.split(' ')[0]}</span>
            </Link>
          );
        })}
      </nav>

      <PlayerPanels />
      <PlayerBar />

      {/* Create Playlist Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogTitle>Create Playlist</DialogTitle>
          <form
            className="mt-4 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (playlistName.trim()) createPlaylist.mutate();
            }}
          >
            <div>
              <label className="block text-xs font-semibold text-neutral-300 mb-1">Name</label>
              <Input
                value={playlistName}
                onChange={(e) => setPlaylistName(e.target.value)}
                placeholder="Late Night Coding"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-300 mb-1">Description</label>
              <Input
                value={playlistDesc}
                onChange={(e) => setPlaylistDesc(e.target.value)}
                placeholder="Optional description..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createPlaylist.isPending}>
                {createPlaylist.isPending ? 'Creating...' : 'Create'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
