'use client';

import { useQuery } from '@tanstack/react-query';
import { Play, Radio } from 'lucide-react';
import { apiFetch, resolveAssetUrl } from '@/lib/api';
import { usePlayerStore } from '@/stores/player-store';
import { formatDuration, type TrackSummary } from '@sonora/shared';
import { Skeleton } from '@sonora/ui';

interface PodcastDetail {
  id: string;
  title: string;
  host: string;
  category: string;
  description: string | null;
  coverUrl: string | null;
  episodes: {
    id: string;
    title: string;
    description: string | null;
    durationSec: number;
    episodeNum: number;
    publishedAt: string;
  }[];
}

export default function PodcastsPage() {
  const playTrack = usePlayerStore((s) => s.playTrack);

  const { data: podcasts, isLoading } = useQuery({
    queryKey: ['podcasts'],
    queryFn: async () => {
      const list = await apiFetch<{ id: string }[]>('/api/v1/podcasts');
      return Promise.all(list.map((p) => apiFetch<PodcastDetail>(`/api/v1/podcasts/${p.id}`)));
    },
  });

  if (isLoading) return <Skeleton className="h-96 rounded-2xl" />;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold flex items-center gap-2.5">
          <Radio className="h-6 w-6 text-[#1ed760]" /> Podcasts & Shows
        </h1>
        <p className="text-sm text-neutral-400">Original audio series on music production and streaming tech</p>
      </div>

      <div className="space-y-6">
        {podcasts?.map((pod) => (
          <div
            key={pod.id}
            className="rounded-2xl border border-white/10 bg-[#121215] p-5 md:p-6 space-y-5"
          >
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
              <img
                src={resolveAssetUrl(pod.coverUrl)}
                alt={pod.title}
                className="h-28 w-28 rounded-xl object-cover bg-neutral-800 shrink-0"
              />
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-[#1ed760]">
                  {pod.category}
                </span>
                <h2 className="text-xl font-bold mt-0.5">{pod.title}</h2>
                <p className="text-xs text-neutral-400">Hosted by {pod.host}</p>
                {pod.description && (
                  <p className="text-sm text-neutral-300 mt-2 max-w-2xl">{pod.description}</p>
                )}
              </div>
            </div>

            <div className="divide-y divide-white/5">
              {pod.episodes.map((ep) => {
                const asTrack: TrackSummary = {
                  id: ep.id,
                  title: ep.title,
                  slug: `episode-${ep.id}`,
                  durationSec: ep.durationSec,
                  trackNumber: ep.episodeNum,
                  explicit: false,
                  playCount: 0,
                  audioUrl: null,
                  hlsManifestUrl: null,
                  coverUrl: pod.coverUrl,
                  mood: 'podcast',
                  bpm: null,
                  artist: {
                    id: pod.id,
                    name: pod.host,
                    slug: pod.id,
                    imageUrl: pod.coverUrl,
                    verified: true,
                    monthlyListeners: 0,
                  },
                  album: {
                    id: pod.id,
                    title: pod.title,
                    coverUrl: pod.coverUrl,
                  },
                };

                return (
                  <div key={ep.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm">{ep.title}</p>
                      <p className="text-xs text-neutral-400 truncate">{ep.description}</p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs text-neutral-400 tabular-nums">
                        {formatDuration(ep.durationSec)}
                      </span>
                      <button
                        type="button"
                        onClick={() => playTrack(asTrack)}
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1ed760] text-black hover:scale-105 transition cursor-pointer"
                        aria-label={`Play ${ep.title}`}
                      >
                        <Play className="h-4 w-4 fill-current ml-0.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
