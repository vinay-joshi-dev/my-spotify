'use client';

import {
  X,
  ArrowUp,
  ArrowDown,
  Trash2,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Mic2,
  ListMusic,
  SlidersHorizontal,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { usePlayerStore } from '@/stores/player-store';
import { apiFetch, resolveAssetUrl } from '@/lib/api';
import { formatDuration, type LyricLine } from '@sonora/shared';
import { Button, Slider } from '@sonora/ui';

interface LyricsResponse {
  trackId: string;
  isSynced: boolean;
  plainText: string;
  lines: LyricLine[];
}

export function PlayerPanels() {
  const {
    activePanel,
    setActivePanel,
    currentTrack,
    queue,
    history,
    isPlaying,
    currentTime,
    duration,
    crossfadeSeconds,
    effectiveQuality,
    playTrack,
    removeFromQueue,
    reorderQueue,
    clearQueue,
    requestSeek,
    togglePlay,
    nextTrack,
    previousTrack,
    setCrossfadeSeconds,
  } = usePlayerStore();

  const { data: lyrics } = useQuery({
    queryKey: ['lyrics', currentTrack?.id],
    queryFn: () => apiFetch<LyricsResponse>(`/api/v1/lyrics/track/${currentTrack?.id}`),
    enabled: Boolean(currentTrack?.id) && (activePanel === 'lyrics' || activePanel === 'fullscreen'),
    retry: false,
  });

  if (activePanel === 'none') return null;

  const activeLyricIndex = lyrics?.lines.length
    ? lyrics.lines.reduce((acc, line, idx) => (line.timeMs <= currentTime * 1000 ? idx : acc), 0)
    : -1;

  if (activePanel === 'fullscreen' && currentTrack) {
    const coverUrl = resolveAssetUrl(currentTrack.coverUrl || currentTrack.album?.coverUrl);
    const effectiveDuration = duration > 0 ? duration : currentTrack.durationSec;

    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-gradient-to-b from-neutral-900 via-[#101014] to-black text-white p-6 md:p-12 overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-widest text-neutral-400">Now Playing</p>
            <p className="text-sm font-semibold text-neutral-200">
              {currentTrack.album?.title || 'Single'} • {effectiveQuality}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActivePanel('none')}
            className="rounded-full bg-white/10 p-2.5 hover:bg-white/20 cursor-pointer"
            aria-label="Close full-screen player"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="my-auto grid grid-cols-1 lg:grid-cols-2 gap-10 items-center max-w-6xl mx-auto w-full py-8">
          <div className="flex flex-col items-center lg:items-start gap-6">
            <div className="aspect-square w-64 sm:w-80 md:w-96 overflow-hidden rounded-2xl shadow-2xl border border-white/10">
              {coverUrl ? (
                <img src={coverUrl} alt={currentTrack.title} className="h-full w-full object-cover" />
              ) : (
                <div className="h-full w-full bg-gradient-to-br from-emerald-600 to-zinc-900" />
              )}
            </div>

            <div className="w-full max-w-md space-y-4">
              <div>
                <h2 className="text-2xl md:text-3xl font-bold">{currentTrack.title}</h2>
                <p className="text-base text-neutral-400">{currentTrack.artist.name}</p>
              </div>

              <div className="space-y-2">
                <Slider
                  value={[Math.min(currentTime, effectiveDuration)]}
                  max={Math.max(1, effectiveDuration)}
                  step={0.5}
                  onValueChange={([v]) => {
                    if (typeof v === 'number') requestSeek(v);
                  }}
                />
                <div className="flex justify-between text-xs text-neutral-400 tabular-nums">
                  <span>{formatDuration(currentTime)}</span>
                  <span>{formatDuration(effectiveDuration)}</span>
                </div>
              </div>

              <div className="flex items-center justify-center gap-6">
                <button
                  type="button"
                  onClick={previousTrack}
                  className="p-2 text-neutral-300 hover:text-white cursor-pointer"
                >
                  <SkipBack className="h-6 w-6 fill-current" />
                </button>
                <button
                  type="button"
                  onClick={togglePlay}
                  className="flex h-14 w-14 items-center justify-center rounded-full bg-[#1ed760] text-black hover:scale-105 transition cursor-pointer"
                >
                  {isPlaying ? <Pause className="h-6 w-6 fill-current" /> : <Play className="h-6 w-6 fill-current ml-0.5" />}
                </button>
                <button
                  type="button"
                  onClick={nextTrack}
                  className="p-2 text-neutral-300 hover:text-white cursor-pointer"
                >
                  <SkipForward className="h-6 w-6 fill-current" />
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-6 max-h-[460px] overflow-y-auto">
            <div className="flex items-center gap-2 mb-4 text-sm font-semibold text-neutral-300">
              <Mic2 className="h-4 w-4 text-[#1ed760]" />
              <span>Synchronized Lyrics</span>
            </div>
            {lyrics?.lines.length ? (
              <div className="space-y-3">
                {lyrics.lines.map((line, idx) => (
                  <button
                    key={`${line.timeMs}-${idx}`}
                    type="button"
                    onClick={() => requestSeek(line.timeMs / 1000)}
                    className={`block w-full text-left text-lg md:text-xl font-semibold transition-colors cursor-pointer ${
                      idx === activeLyricIndex
                        ? 'text-white'
                        : idx < activeLyricIndex
                          ? 'text-neutral-500 hover:text-neutral-300'
                          : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    {line.text}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-neutral-400 whitespace-pre-line">
                {lyrics?.plainText || 'No lyrics available for this track.'}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <aside className="fixed right-0 top-0 bottom-20 md:bottom-[88px] z-30 w-full sm:w-96 border-l border-white/10 bg-[#121215] p-4 flex flex-col shadow-2xl">
      <div className="flex items-center justify-between pb-3 border-b border-white/10">
        <div className="flex items-center gap-2 font-bold text-white">
          {activePanel === 'queue' ? (
            <>
              <ListMusic className="h-4 w-4 text-[#1ed760]" />
              <span>Playback Queue</span>
            </>
          ) : (
            <>
              <Mic2 className="h-4 w-4 text-[#1ed760]" />
              <span>Lyrics</span>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={() => setActivePanel('none')}
          className="rounded-full p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {activePanel === 'queue' ? (
        <div className="flex-1 overflow-y-auto py-3 space-y-5">
          {currentTrack && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-2">
                Now Playing
              </p>
              <div className="flex items-center gap-3 rounded-lg bg-white/5 p-2.5">
                <img
                  src={resolveAssetUrl(currentTrack.coverUrl || currentTrack.album?.coverUrl)}
                  alt={currentTrack.title}
                  className="h-10 w-10 rounded object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[#1ed760]">{currentTrack.title}</p>
                  <p className="truncate text-xs text-neutral-400">{currentTrack.artist.name}</p>
                </div>
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                Next in Queue ({queue.length})
              </p>
              {queue.length > 0 && (
                <Button variant="ghost" size="sm" onClick={clearQueue}>
                  Clear
                </Button>
              )}
            </div>
            {queue.length === 0 ? (
              <p className="text-xs text-neutral-500 py-4">Queue is empty. Add songs from any album or playlist.</p>
            ) : (
              <div className="space-y-1.5">
                {queue.map((t, idx) => (
                  <div
                    key={`${t.id}-${idx}`}
                    className="group flex items-center gap-2 rounded-lg p-2 hover:bg-white/5"
                  >
                    <button
                      type="button"
                      onClick={() => playTrack(t)}
                      className="flex flex-1 items-center gap-2.5 min-w-0 text-left cursor-pointer"
                    >
                      <img
                        src={resolveAssetUrl(t.coverUrl || t.album?.coverUrl)}
                        alt={t.title}
                        className="h-9 w-9 rounded object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-white">{t.title}</p>
                        <p className="truncate text-xs text-neutral-400">{t.artist.name}</p>
                      </div>
                    </button>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => reorderQueue(idx, idx - 1)}
                        disabled={idx === 0}
                        className="p-1 text-neutral-400 hover:text-white disabled:opacity-30 cursor-pointer"
                        aria-label="Move up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => reorderQueue(idx, idx + 1)}
                        disabled={idx === queue.length - 1}
                        className="p-1 text-neutral-400 hover:text-white disabled:opacity-30 cursor-pointer"
                        aria-label="Move down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeFromQueue(idx)}
                        className="p-1 text-neutral-400 hover:text-red-400 cursor-pointer"
                        aria-label="Remove from queue"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3 space-y-2">
            <div className="flex items-center justify-between text-xs text-neutral-300">
              <span className="flex items-center gap-1.5">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#1ed760]" /> Crossfade
              </span>
              <span>{crossfadeSeconds === 0 ? 'Gapless (0s)' : `${crossfadeSeconds}s`}</span>
            </div>
            <Slider
              value={[crossfadeSeconds]}
              max={12}
              step={1}
              onValueChange={([v]) => {
                if (typeof v === 'number') setCrossfadeSeconds(v);
              }}
            />
          </div>

          {history.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-2">
                Recently Played
              </p>
              <div className="space-y-1">
                {history.slice(0, 6).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => playTrack(t)}
                    className="flex w-full items-center gap-2.5 rounded-md p-1.5 hover:bg-white/5 text-left cursor-pointer"
                  >
                    <img
                      src={resolveAssetUrl(t.coverUrl || t.album?.coverUrl)}
                      alt={t.title}
                      className="h-8 w-8 rounded object-cover"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-neutral-200">{t.title}</p>
                      <p className="truncate text-[11px] text-neutral-500">{t.artist.name}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto py-4 space-y-3">
          {lyrics?.lines.length ? (
            lyrics.lines.map((line, idx) => (
              <button
                key={`${line.timeMs}-${idx}`}
                type="button"
                onClick={() => requestSeek(line.timeMs / 1000)}
                className={`block w-full text-left text-base font-semibold transition-colors cursor-pointer ${
                  idx === activeLyricIndex
                    ? 'text-[#1ed760]'
                    : idx < activeLyricIndex
                      ? 'text-neutral-500 hover:text-neutral-300'
                      : 'text-neutral-300 hover:text-white'
                }`}
              >
                {line.text}
              </button>
            ))
          ) : (
            <p className="text-sm text-neutral-400 whitespace-pre-line">
              {lyrics?.plainText || 'No lyrics available for this track.'}
            </p>
          )}
        </div>
      )}
    </aside>
  );
}
