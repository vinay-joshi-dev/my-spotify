'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Crown, ShieldCheck, Bell, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { signOut, useSession } from '@/lib/auth-client';
import { usePlayerStore } from '@/stores/player-store';
import { Badge, Button, Input, Skeleton } from '@sonora/ui';
import { useRouter } from 'next/navigation';

interface Plan {
  id: 'FREE' | 'PREMIUM_MONTHLY' | 'PREMIUM_YEARLY';
  name: string;
  priceUsdCents: number;
  priceInrPaise: number;
  maxAudioQuality: string;
  offlineDownloads: boolean;
}

interface MeResponse {
  id: string;
  name: string;
  username: string | null;
  bio: string | null;
  isProfilePublic: boolean;
  showListeningActivity: boolean;
  entitlements: { tier: string; isPremium: boolean; maxAudioQuality: string };
  preference: {
    preferredQuality: 'STANDARD' | 'HIGH' | 'LOSSLESS';
    crossfadeSeconds: number;
    explicitFilter: boolean;
  } | null;
}

export default function SettingsPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const queryClient = useQueryClient();
  const setCrossfadeSeconds = usePlayerStore((s) => s.setCrossfadeSeconds);
  const setQuality = usePlayerStore((s) => s.setQuality);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');

  const { data: me, isLoading } = useQuery({
    queryKey: ['users', 'me'],
    queryFn: async () => {
      const data = await apiFetch<MeResponse>('/api/v1/users/me');
      setName(data.name);
      setBio(data.bio || '');
      return data;
    },
    enabled: Boolean(session?.user),
  });

  const { data: plans } = useQuery({
    queryKey: ['subscriptions', 'plans'],
    queryFn: () => apiFetch<Plan[]>('/api/v1/subscriptions/plans'),
  });

  const { data: payments } = useQuery({
    queryKey: ['payments', 'history'],
    queryFn: () =>
      apiFetch<{ id: string; provider: string; amount: number; currency: string; status: string; createdAt: string }[]>(
        '/api/v1/payments/history'
      ),
    enabled: Boolean(session?.user),
  });

  const { data: sessionsList } = useQuery({
    queryKey: ['auth', 'sessions'],
    queryFn: () =>
      apiFetch<{ id: string; userAgent: string | null; ipAddress: string | null; createdAt: string }[]>(
        '/api/v1/auth/sessions'
      ),
    enabled: Boolean(session?.user),
  });

  const { data: notifications } = useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      apiFetch<{ items: { id: string; title: string; message: string; isRead: boolean }[] }>(
        '/api/v1/notifications'
      ),
    enabled: Boolean(session?.user),
  });

  const updateProfile = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/api/v1/users/me', { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: () => {
      setStatusMsg('Settings saved');
      void queryClient.invalidateQueries({ queryKey: ['users', 'me'] });
    },
  });

  const startCheckout = useMutation({
    mutationFn: (payload: { planId: string; provider: 'STRIPE' | 'RAZORPAY'; currency: 'USD' | 'INR' }) =>
      apiFetch<{ checkoutUrl?: string; orderId?: string }>('/api/v1/payments/checkout', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      if (res.checkoutUrl) {
        window.location.href = res.checkoutUrl;
      } else if (res.orderId) {
        setStatusMsg(`Razorpay order created: ${res.orderId}`);
      }
    },
    onError: (err) => setStatusMsg(err instanceof Error ? err.message : 'Checkout unavailable'),
  });

  const cancelSub = useMutation({
    mutationFn: () => apiFetch('/api/v1/subscriptions/cancel', { method: 'POST' }),
    onSuccess: () => {
      setStatusMsg('Subscription set to cancel at period end');
      void queryClient.invalidateQueries({ queryKey: ['users', 'me'] });
    },
  });

  const revokeSession = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/auth/sessions/${id}`, { method: 'DELETE' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['auth', 'sessions'] }),
  });

  const deleteAccount = useMutation({
    mutationFn: () => apiFetch('/api/v1/users/me', { method: 'DELETE' }),
    onSuccess: async () => {
      await signOut();
      router.push('/');
    },
  });

  if (isLoading || !me) return <Skeleton className="h-96 rounded-2xl" />;

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold">Account & Settings</h1>
        {statusMsg && <p className="mt-2 text-xs font-semibold text-[#1ed760]">{statusMsg}</p>}
      </div>

      {/* Profile & Privacy */}
      <section className="rounded-2xl border border-white/10 bg-[#121215] p-6 space-y-4">
        <h2 className="text-lg font-bold">Profile & Privacy</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1">Display Name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1">Bio</label>
            <Input value={bio} onChange={(e) => setBio(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-wrap gap-6 pt-2 text-sm">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={me.isProfilePublic}
              onChange={(e) => updateProfile.mutate({ isProfilePublic: e.target.checked })}
            />
            <span>Public Profile</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={me.showListeningActivity}
              onChange={(e) => updateProfile.mutate({ showListeningActivity: e.target.checked })}
            />
            <span>Share Listening Activity with Friends</span>
          </label>
        </div>
        <Button onClick={() => updateProfile.mutate({ name, bio })}>Save Profile</Button>
      </section>

      {/* Audio Preferences */}
      <section className="rounded-2xl border border-white/10 bg-[#121215] p-6 space-y-4">
        <h2 className="text-lg font-bold">Audio Playback</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1">
              Preferred Audio Quality (Max allowed: {me.entitlements.maxAudioQuality})
            </label>
            <select
              value={me.preference?.preferredQuality ?? 'STANDARD'}
              onChange={(e) => {
                const q = e.target.value as 'STANDARD' | 'HIGH' | 'LOSSLESS';
                setQuality(q);
                updateProfile.mutate({ preferredQuality: q });
              }}
              className="w-full rounded-md border border-white/15 bg-[#1a1a1d] px-3 py-2 text-sm"
            >
              <option value="STANDARD">Standard (128 kbps)</option>
              <option value="HIGH">High (256 kbps)</option>
              <option value="LOSSLESS">Lossless / 320 kbps (Premium)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1">
              Crossfade Duration (seconds)
            </label>
            <Input
              type="number"
              min={0}
              max={12}
              defaultValue={me.preference?.crossfadeSeconds ?? 0}
              onBlur={(e) => {
                const sec = Number(e.target.value);
                setCrossfadeSeconds(sec);
                updateProfile.mutate({ crossfadeSeconds: sec });
              }}
            />
          </div>
        </div>
      </section>

      {/* Subscription & Billing */}
      <section id="subscription" className="rounded-2xl border border-white/10 bg-[#121215] p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Crown className="h-5 w-5 text-[#1ed760]" /> Subscription Plans
          </h2>
          <Badge variant={me.entitlements.isPremium ? 'accent' : 'default'}>
            Current: {me.entitlements.tier}
          </Badge>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {plans?.map((plan) => (
            <div
              key={plan.id}
              className="rounded-xl border border-white/10 bg-white/[0.03] p-4 flex flex-col justify-between space-y-4"
            >
              <div>
                <p className="font-bold">{plan.name}</p>
                <p className="text-xl font-black mt-1">
                  ${(plan.priceUsdCents / 100).toFixed(2)}{' '}
                  <span className="text-xs font-normal text-neutral-400">
                    / ₹{(plan.priceInrPaise / 100).toFixed(0)}
                  </span>
                </p>
                <p className="text-xs text-neutral-400 mt-2">
                  Max quality: {plan.maxAudioQuality} • Offline: {plan.offlineDownloads ? 'Yes' : 'No'}
                </p>
              </div>
              {plan.id !== 'FREE' && (
                <div className="space-y-2">
                  <Button
                    size="sm"
                    className="w-full"
                    onClick={() =>
                      startCheckout.mutate({ planId: plan.id, provider: 'STRIPE', currency: 'USD' })
                    }
                  >
                    Pay with Stripe (USD)
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full"
                    onClick={() =>
                      startCheckout.mutate({ planId: plan.id, provider: 'RAZORPAY', currency: 'INR' })
                    }
                  >
                    Pay with Razorpay (INR)
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>

        {me.entitlements.isPremium && (
          <Button variant="ghost" size="sm" onClick={() => cancelSub.mutate()}>
            Cancel Subscription at Period End
          </Button>
        )}

        {payments && payments.length > 0 && (
          <div className="pt-2 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-neutral-400">Payment History</p>
            {payments.map((p) => (
              <div key={p.id} className="flex justify-between text-xs border-b border-white/5 py-1.5">
                <span>
                  {p.provider} • {(p.amount / 100).toFixed(2)} {p.currency}
                </span>
                <Badge>{p.status}</Badge>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Notifications */}
      <section id="notifications" className="rounded-2xl border border-white/10 bg-[#121215] p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#1ed760]" /> Notifications
          </h2>
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              await apiFetch('/api/v1/notifications/read-all', { method: 'POST' });
              void queryClient.invalidateQueries({ queryKey: ['notifications'] });
            }}
          >
            Mark all read
          </Button>
        </div>
        {notifications?.items.length ? (
          notifications.items.map((n) => (
            <div key={n.id} className="rounded-lg bg-white/[0.04] p-3 text-xs">
              <p className="font-bold">{n.title}</p>
              <p className="text-neutral-400">{n.message}</p>
            </div>
          ))
        ) : (
          <p className="text-xs text-neutral-400">No notifications.</p>
        )}
      </section>

      {/* Active Sessions */}
      <section className="rounded-2xl border border-white/10 bg-[#121215] p-6 space-y-3">
        <h2 className="text-lg font-bold flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#1ed760]" /> Active Sessions
        </h2>
        {sessionsList?.map((s) => (
          <div key={s.id} className="flex items-center justify-between text-xs border-b border-white/5 py-2">
            <span className="truncate max-w-md text-neutral-300">
              {s.userAgent || 'Web Session'} ({s.ipAddress || 'local'})
            </span>
            <Button size="sm" variant="ghost" onClick={() => revokeSession.mutate(s.id)}>
              Revoke
            </Button>
          </div>
        ))}
      </section>

      {/* Danger Zone */}
      <section className="rounded-2xl border border-red-500/30 bg-red-950/20 p-6 flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-red-300">Delete Account</h2>
          <p className="text-xs text-neutral-400">Permanently delete your account, playlists, and history.</p>
        </div>
        <Button variant="danger" size="sm" onClick={() => deleteAccount.mutate()}>
          <Trash2 className="h-4 w-4" /> Delete Account
        </Button>
      </section>
    </div>
  );
}
