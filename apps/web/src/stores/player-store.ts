'use client';

import { create } from 'zustand';
import type { AudioQuality, RepeatMode, TrackSummary } from '@sonora/shared';

export type PlayerPanel = 'none' | 'queue' | 'lyrics' | 'fullscreen';

export interface PlayerState {
  currentTrack: TrackSummary | null;
  queue: TrackSummary[];
  history: TrackSummary[];
  isPlaying: boolean;
  isBuffering: boolean;
  isLoadingStream: boolean;
  streamError: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  playbackSpeed: number;
  crossfadeSeconds: number;
  quality: AudioQuality;
  effectiveQuality: AudioQuality;
  activePanel: PlayerPanel;
  seekRequestSec: number | null;
  sessionCode: string | null;

  playTrack: (track: TrackSummary, newQueue?: TrackSummary[]) => void;
  setQueue: (tracks: TrackSummary[], startIndex?: number) => void;
  addToQueue: (track: TrackSummary, playNext?: boolean) => void;
  removeFromQueue: (index: number) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  togglePlay: () => void;
  setIsPlaying: (playing: boolean) => void;
  setBuffering: (buffering: boolean) => void;
  setLoadingStream: (loading: boolean) => void;
  setStreamError: (error: string | null) => void;
  setProgress: (currentTime: number, duration: number) => void;
  requestSeek: (sec: number) => void;
  clearSeekRequest: () => void;
  nextTrack: () => void;
  previousTrack: () => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setPlaybackSpeed: (speed: number) => void;
  setCrossfadeSeconds: (sec: number) => void;
  setQuality: (q: AudioQuality) => void;
  setEffectiveQuality: (q: AudioQuality) => void;
  setActivePanel: (panel: PlayerPanel) => void;
  togglePanel: (panel: Exclude<PlayerPanel, 'none'>) => void;
  setSessionCode: (code: string | null) => void;
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  currentTrack: null,
  queue: [],
  history: [],
  isPlaying: false,
  isBuffering: false,
  isLoadingStream: false,
  streamError: null,
  currentTime: 0,
  duration: 0,
  volume: 0.85,
  isMuted: false,
  shuffle: false,
  repeatMode: 'OFF',
  playbackSpeed: 1,
  crossfadeSeconds: 0,
  quality: 'HIGH',
  effectiveQuality: 'STANDARD',
  activePanel: 'none',
  seekRequestSec: null,
  sessionCode: null,

  playTrack: (track, newQueue) => {
    const state = get();
    const prev = state.currentTrack;
    const history =
      prev && prev.id !== track.id
        ? [prev, ...state.history.filter((t) => t.id !== prev.id)].slice(0, 30)
        : state.history;

    let nextQueue = state.queue;
    if (newQueue) {
      const idx = newQueue.findIndex((t) => t.id === track.id);
      nextQueue = idx >= 0 ? newQueue.slice(idx + 1) : newQueue.filter((t) => t.id !== track.id);
    } else {
      nextQueue = state.queue.filter((t) => t.id !== track.id);
    }

    set({
      currentTrack: track,
      queue: nextQueue,
      history,
      isPlaying: true,
      currentTime: 0,
      duration: track.durationSec,
      streamError: null,
    });
  },

  setQueue: (tracks, startIndex = 0) => {
    const chosen = tracks[startIndex];
    if (!chosen) return;
    set({
      currentTrack: chosen,
      queue: tracks.slice(startIndex + 1),
      isPlaying: true,
      currentTime: 0,
      duration: chosen.durationSec,
      streamError: null,
    });
  },

  addToQueue: (track, playNext = false) => {
    const state = get();
    if (!state.currentTrack) {
      set({
        currentTrack: track,
        isPlaying: true,
        currentTime: 0,
        duration: track.durationSec,
      });
      return;
    }
    const filtered = state.queue.filter((t) => t.id !== track.id);
    set({
      queue: playNext ? [track, ...filtered] : [...filtered, track],
    });
  },

  removeFromQueue: (index) => {
    set((state) => ({
      queue: state.queue.filter((_, idx) => idx !== index),
    }));
  },

  reorderQueue: (fromIndex, toIndex) => {
    set((state) => {
      const list = [...state.queue];
      if (fromIndex < 0 || fromIndex >= list.length || toIndex < 0 || toIndex >= list.length) {
        return state;
      }
      const [moved] = list.splice(fromIndex, 1);
      if (moved) list.splice(toIndex, 0, moved);
      return { queue: list };
    });
  },

  clearQueue: () => set({ queue: [] }),

  togglePlay: () => {
    const state = get();
    if (!state.currentTrack) return;
    set({ isPlaying: !state.isPlaying });
  },

  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setBuffering: (buffering) => set({ isBuffering: buffering }),
  setLoadingStream: (loading) => set({ isLoadingStream: loading }),
  setStreamError: (error) => set({ streamError: error }),
  setProgress: (currentTime, duration) => set({ currentTime, duration }),
  requestSeek: (sec) => set({ seekRequestSec: sec, currentTime: sec }),
  clearSeekRequest: () => set({ seekRequestSec: null }),

  nextTrack: () => {
    const state = get();
    if (!state.currentTrack) return;

    if (state.repeatMode === 'ONE') {
      set({ seekRequestSec: 0, currentTime: 0, isPlaying: true });
      return;
    }

    if (state.queue.length === 0) {
      if (state.repeatMode === 'ALL' && state.history.length > 0) {
        const reversed = [...state.history].reverse();
        const first = reversed[0];
        if (first) {
          set({
            currentTrack: first,
            queue: [...reversed.slice(1), state.currentTrack],
            history: [],
            currentTime: 0,
            duration: first.durationSec,
            isPlaying: true,
          });
          return;
        }
      }
      set({ isPlaying: false, currentTime: 0 });
      return;
    }

    const nextIdx = state.shuffle ? Math.floor(Math.random() * state.queue.length) : 0;
    const next = state.queue[nextIdx];
    if (!next) return;

    const remaining = state.queue.filter((_, idx) => idx !== nextIdx);
    const updatedQueue =
      state.repeatMode === 'ALL' ? [...remaining, state.currentTrack] : remaining;

    set({
      currentTrack: next,
      queue: updatedQueue,
      history: [state.currentTrack, ...state.history.filter((t) => t.id !== state.currentTrack?.id)].slice(0, 30),
      currentTime: 0,
      duration: next.durationSec,
      isPlaying: true,
      streamError: null,
    });
  },

  previousTrack: () => {
    const state = get();
    if (!state.currentTrack) return;

    if (state.currentTime > 3 || state.history.length === 0) {
      set({ seekRequestSec: 0, currentTime: 0, isPlaying: true });
      return;
    }

    const [prev, ...restHistory] = state.history;
    if (!prev) return;
    set({
      currentTrack: prev,
      queue: [state.currentTrack, ...state.queue],
      history: restHistory,
      currentTime: 0,
      duration: prev.durationSec,
      isPlaying: true,
      streamError: null,
    });
  },

  setVolume: (vol) => set({ volume: Math.max(0, Math.min(1, vol)), isMuted: vol === 0 }),
  toggleMute: () => set((s) => ({ isMuted: !s.isMuted })),
  toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),
  cycleRepeat: () =>
    set((s) => ({
      repeatMode: s.repeatMode === 'OFF' ? 'ALL' : s.repeatMode === 'ALL' ? 'ONE' : 'OFF',
    })),
  setPlaybackSpeed: (speed) => set({ playbackSpeed: speed }),
  setCrossfadeSeconds: (sec) => set({ crossfadeSeconds: Math.max(0, Math.min(12, sec)) }),
  setQuality: (q) => set({ quality: q }),
  setEffectiveQuality: (q) => set({ effectiveQuality: q }),
  setActivePanel: (panel) => set({ activePanel: panel }),
  togglePanel: (panel) =>
    set((s) => ({ activePanel: s.activePanel === panel ? 'none' : panel })),
  setSessionCode: (code) => set({ sessionCode: code }),
}));
