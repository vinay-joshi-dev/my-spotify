'use client';

import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Volume2,
  VolumeX,
  ListMusic,
  Mic2,
  Maximize2,
  Heart,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import Link from 'next/link';
import { Slider } from '@sonora/ui';
import { formatDuration } from '@sonora/shared';
import { usePlayerStore } from '@/stores/player-store';
import { apiFetch, resolveAssetUrl } from '@/lib/api';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

export function PlayerBar() {
  const queryClient = useQueryClient();
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    isLoadingStream,
    streamError,
    currentTime,
    duration,
    volume,
    isMuted,
    shuffle,
    repeatMode,
    quality,
    effectiveQuality,
    playbackSpeed,
    activePanel,
    togglePlay,
    nextTrack,
    previousTrack,
    requestSeek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    setQuality,
    setPlaybackSpeed,
    togglePanel,
  } = usePlayerStore();

  const [likedOverride, setLikedOverride] = useState<Record<string, boolean>>({});

  const likeMutation = useMutation({
    mutationFn: async ({ trackId, nextLiked }: { trackId: string; nextLiked: boolean }) => {
      await apiFetch(`/api/v1/library/liked-tracks/${trackId}`, {
        method: nextLiked ? 'POST' : 'DELETE',
      });
      return { trackId, nextLiked };
    },
    onSuccess: ({ trackId, nextLiked }) => {
      setLikedOverride((prev) => ({ ...prev, [trackId]: nextLiked }));
      void queryClient.invalidateQueries({ queryKey: ['library'] });
      void queryClient.invalidateQueries({ queryKey: ['home'] });
    },
  });

  if (!currentTrack) {
    return (
      <footer className="fixed bottom-14 md:bottom-0 left-0 right-0 z-40 h-16 md:h-20 border-t border-white/10 bg-[#0b0b0d]/95 backdrop-blur-md px-4 flex items-center justify-between text-xs text-neutral-400">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded bg-white/5 flex items-center justify-center">
            <ListMusic className="h-4 w-4 text-neutral-500" />
          </div>
          <div>
            <p className="font-medium text-neutral-300">Ready to stream</p>
            <p className="text-[11px] text-neutral-500">Pick any track, album, or radio mix to start</p>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-4 text-[11px] text-neutral-500">
          <span>Space: Play/Pause</span>
          <span>L: Lyrics</span>
          <span>Q: Queue</span>
        </div>
      </footer>
    );
  }

  const coverUrl = resolveAssetUrl(currentTrack.coverUrl || currentTrack.album?.coverUrl);
  const isLiked = likedOverride[currentTrack.id] ?? Boolean(currentTrack.isLiked);
  const effectiveDuration = duration > 0 ? duration : currentTrack.durationSec;

  return (
    <footer
      data-testid="player-bar"
      className="fixed bottom-14 md:bottom-0 left-0 right-0 z-40 h-16 md:h-[88px] border-t border-white/10 bg-[#0b0b0d]/95 backdrop-blur-md px-3 md:px-5 flex items-center justify-between gap-3"
    >
      {/* Left: Track info */}
      <div className="flex items-center gap-3 min-w-0 w-[55%] md:w-[30%]">
        <button
          type="button"
          onClick={() => togglePanel('fullscreen')}
          className="relative h-11 w-11 md:h-14 md:w-14 shrink-0 overflow-hidden rounded-md bg-neutral-800 group cursor-pointer"
          aria-label="Expand now playing"
        >
          {coverUrl ? (
            <img src={coverUrl} alt={currentTrack.title} className="h-full w-full object-cover" />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-emerald-600 to-neutral-900" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => togglePanel('fullscreen')}
              className="truncate text-sm font-semibold text-white hover:underline text-left cursor-pointer"
            >
              {currentTrack.title}
            </button>
            {streamError && (
              <span title={streamError} className="text-red-400 shrink-0">
                <AlertCircle className="h-3.5 w-3.5" />
              </span>
            )}
          </div>
          <Link
            href={`/artist/${currentTrack.artist.id}`}
            className="block truncate text-xs text-neutral-400 hover:text-white hover:underline"
          >
            {currentTrack.artist.name}
          </Link>
        </div>

        <button
          type="button"
          onClick={() =>
            likeMutation.mutate({ trackId: currentTrack.id, nextLiked: !isLiked })
          }
          aria-label={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
          className="hidden sm:inline-flex p-1.5 text-neutral-400 hover:text-white cursor-pointer"
        >
          <Heart
            className={`h-4 w-4 ${isLiked ? 'fill-[#1ed760] text-[#1ed760]' : ''}`}
          />
        </button>
      </div>

      {/* Center: Playback controls & Scrubber */}
      <div className="flex flex-col items-center gap-1.5 md:w-[40%] max-w-xl">
        <div className="flex items-center gap-3 md:gap-5">
          <button
            type="button"
            onClick={toggleShuffle}
            aria-label="Toggle shuffle"
            className={`hidden md:inline-flex cursor-pointer transition-colors ${
              shuffle ? 'text-[#1ed760]' : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Shuffle className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={previousTrack}
            aria-label="Previous track"
            className="text-neutral-300 hover:text-white cursor-pointer"
          >
            <SkipBack className="h-4 w-4 md:h-5 md:w-5 fill-current" />
          </button>

          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            data-testid="player-toggle"
            className="flex h-8 w-8 md:h-9 md:w-9 items-center justify-center rounded-full bg-white text-black hover:scale-105 active:scale-95 transition cursor-pointer"
          >
            {isLoadingStream || isBuffering ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={nextTrack}
            aria-label="Next track"
            className="text-neutral-300 hover:text-white cursor-pointer"
          >
            <SkipForward className="h-4 w-4 md:h-5 md:w-5 fill-current" />
          </button>

          <button
            type="button"
            onClick={cycleRepeat}
            aria-label={`Repeat mode: ${repeatMode}`}
            className={`hidden md:inline-flex cursor-pointer transition-colors ${
              repeatMode !== 'OFF' ? 'text-[#1ed760]' : 'text-neutral-400 hover:text-white'
            }`}
          >
            {repeatMode === 'ONE' ? (
              <Repeat1 className="h-4 w-4" />
            ) : (
              <Repeat className="h-4 w-4" />
            )}
          </button>
        </div>

        <div className="hidden md:flex items-center gap-2 w-full">
          <span className="w-10 text-right text-[11px] tabular-nums text-neutral-400">
            {formatDuration(currentTime)}
          </span>
          <Slider
            aria-label="Seek progress"
            value={[Math.min(currentTime, effectiveDuration)]}
            max={Math.max(1, effectiveDuration)}
            step={0.5}
            onValueChange={([val]) => {
              if (typeof val === 'number') requestSeek(val);
            }}
          />
          <span className="w-10 text-[11px] tabular-nums text-neutral-400">
            {formatDuration(effectiveDuration)}
          </span>
        </div>
      </div>

      {/* Right: Quality, Speed, Lyrics, Queue, Volume, Fullscreen */}
      <div className="hidden md:flex items-center justify-end gap-2.5 w-[30%]">
        <select
          aria-label="Audio quality"
          value={quality}
          onChange={(e) => setQuality(e.target.value as 'STANDARD' | 'HIGH' | 'LOSSLESS')}
          className="rounded bg-white/5 px-1.5 py-1 text-[10px] font-semibold text-neutral-300 border border-white/10 hover:border-white/25 focus:outline-none cursor-pointer"
          title={`Effective stream quality: ${effectiveQuality}`}
        >
          <option value="STANDARD" className="bg-[#18181b]">128k</option>
          <option value="HIGH" className="bg-[#18181b]">256k</option>
          <option value="LOSSLESS" className="bg-[#18181b]">320k HQ</option>
        </select>

        <select
          aria-label="Playback speed"
          value={playbackSpeed}
          onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
          className="rounded bg-white/5 px-1.5 py-1 text-[10px] font-semibold text-neutral-300 border border-white/10 hover:border-white/25 focus:outline-none cursor-pointer"
        >
          {[0.75, 1, 1.25, 1.5, 2].map((spd) => (
            <option key={spd} value={spd} className="bg-[#18181b]">
              {spd}x
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => togglePanel('lyrics')}
          aria-label="Toggle lyrics"
          className={`p-1.5 rounded cursor-pointer ${
            activePanel === 'lyrics' ? 'text-[#1ed760]' : 'text-neutral-400 hover:text-white'
          }`}
        >
          <Mic2 className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => togglePanel('queue')}
          aria-label="Toggle queue"
          className={`p-1.5 rounded cursor-pointer ${
            activePanel === 'queue' ? 'text-[#1ed760]' : 'text-neutral-400 hover:text-white'
          }`}
        >
          <ListMusic className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2 w-24">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted ? 'Unmute' : 'Mute'}
            className="text-neutral-400 hover:text-white cursor-pointer"
          >
            {isMuted || volume === 0 ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>
          <Slider
            aria-label="Volume"
            value={[isMuted ? 0 : volume * 100]}
            max={100}
            step={1}
            onValueChange={([v]) => {
              if (typeof v === 'number') setVolume(v / 100);
            }}
          />
        </div>

        <button
          type="button"
          onClick={() => togglePanel('fullscreen')}
          aria-label="Full screen player"
          className="p-1.5 text-neutral-400 hover:text-white cursor-pointer"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>
    </footer>
  );
}
