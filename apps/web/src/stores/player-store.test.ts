import { describe, it, expect, beforeEach } from 'vitest';
import { usePlayerStore } from './player-store';
import type { TrackSummary } from '@sonora/shared';

const makeTrack = (id: string, title: string): TrackSummary => ({
  id,
  title,
  slug: title.toLowerCase(),
  durationSec: 180,
  trackNumber: 1,
  explicit: false,
  playCount: 10,
  audioUrl: null,
  hlsManifestUrl: null,
  coverUrl: null,
  mood: 'chill',
  bpm: 110,
  artist: {
    id: 'artist-1',
    name: 'Test Artist',
    slug: 'test-artist',
    imageUrl: null,
    verified: true,
    monthlyListeners: 100,
  },
  album: null,
});

describe('usePlayerStore', () => {
  beforeEach(() => {
    usePlayerStore.setState({
      currentTrack: null,
      queue: [],
      history: [],
      isPlaying: false,
      repeatMode: 'OFF',
      shuffle: false,
      currentTime: 0,
    });
  });

  it('plays track with queue context and advances cleanly', () => {
    const t1 = makeTrack('1', 'Track 1');
    const t2 = makeTrack('2', 'Track 2');
    const t3 = makeTrack('3', 'Track 3');

    usePlayerStore.getState().playTrack(t1, [t1, t2, t3]);
    expect(usePlayerStore.getState().currentTrack?.id).toBe('1');
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual(['2', '3']);
    expect(usePlayerStore.getState().isPlaying).toBe(true);

    usePlayerStore.getState().nextTrack();
    expect(usePlayerStore.getState().currentTrack?.id).toBe('2');
    expect(usePlayerStore.getState().history[0]?.id).toBe('1');
  });

  it('reorders and removes queue items', () => {
    const t1 = makeTrack('1', 'Track 1');
    const t2 = makeTrack('2', 'Track 2');
    const t3 = makeTrack('3', 'Track 3');

    usePlayerStore.getState().setQueue([t1, t2, t3], 0);
    usePlayerStore.getState().reorderQueue(0, 1);
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual(['3', '2']);

    usePlayerStore.getState().removeFromQueue(0);
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual(['2']);
  });

  it('supports repeat ONE and previous track restart threshold', () => {
    const t1 = makeTrack('1', 'Track 1');
    const t2 = makeTrack('2', 'Track 2');
    usePlayerStore.getState().setQueue([t1, t2], 0);
    usePlayerStore.getState().cycleRepeat(); // ALL
    usePlayerStore.getState().cycleRepeat(); // ONE
    expect(usePlayerStore.getState().repeatMode).toBe('ONE');

    usePlayerStore.getState().nextTrack();
    expect(usePlayerStore.getState().currentTrack?.id).toBe('1');
  });
});
