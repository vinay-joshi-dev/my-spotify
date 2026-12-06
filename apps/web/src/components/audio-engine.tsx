'use client';

import { useEffect, useRef } from 'react';
import Hls from 'hls.js';
import { usePlayerStore } from '@/stores/player-store';
import { apiFetch, resolveAssetUrl } from '@/lib/api';
import type { AudioQuality, StreamUrlPayload } from '@sonora/shared';

interface SignedResponse extends StreamUrlPayload {
  requestedQuality?: AudioQuality;
}

export function AudioEngine() {
  const deckARef = useRef<HTMLAudioElement | null>(null);
  const deckBRef = useRef<HTMLAudioElement | null>(null);
  const activeDeckRef = useRef<'A' | 'B'>('A');
  const hlsRef = useRef<Hls | null>(null);
  const preloadedRef = useRef<{ trackId: string; url: string; quality: AudioQuality } | null>(null);
  const retryTrackIdRef = useRef<string | null>(null);
  const crossfadeActiveRef = useRef<boolean>(false);
  const lastLoadedTrackIdRef = useRef<string | null>(null);
  const lastQualityRef = useRef<AudioQuality>('HIGH');

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const queue = usePlayerStore((s) => s.queue);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const volume = usePlayerStore((s) => s.volume);
  const isMuted = usePlayerStore((s) => s.isMuted);
  const playbackSpeed = usePlayerStore((s) => s.playbackSpeed);
  const crossfadeSeconds = usePlayerStore((s) => s.crossfadeSeconds);
  const quality = usePlayerStore((s) => s.quality);
  const repeatMode = usePlayerStore((s) => s.repeatMode);
  const seekRequestSec = usePlayerStore((s) => s.seekRequestSec);

  const getActiveAudio = (): HTMLAudioElement | null =>
    activeDeckRef.current === 'A' ? deckARef.current : deckBRef.current;

  const getStandbyAudio = (): HTMLAudioElement | null =>
    activeDeckRef.current === 'A' ? deckBRef.current : deckARef.current;

  const fetchStreamUrl = async (trackId: string, q: AudioQuality, isEpisode: boolean): Promise<SignedResponse> => {
    const endpoint = isEpisode
      ? `/api/v1/streaming/episodes/${trackId}/url`
      : `/api/v1/streaming/tracks/${trackId}/url?quality=${q}`;
    return apiFetch<SignedResponse>(endpoint);
  };

  const recordPlaybackEvent = (
    trackId: string,
    eventType: 'PLAY' | 'PAUSE' | 'COMPLETE' | 'SKIP' | 'SEEK',
    positionSec: number,
    durationListenedSec = 0
  ) => {
    void apiFetch('/api/v1/player/events', {
      method: 'POST',
      body: JSON.stringify({
        trackId,
        eventType,
        positionSec,
        durationListenedSec,
        quality: usePlayerStore.getState().effectiveQuality,
        source: 'web',
      }),
    }).catch(() => undefined);
  };

  // Load new track or quality change
  useEffect(() => {
    if (!currentTrack) return;

    const sameTrack = lastLoadedTrackIdRef.current === currentTrack.id;
    const sameQuality = lastQualityRef.current === quality;
    if (sameTrack && sameQuality) return;

    const resumeAtSec = sameTrack ? usePlayerStore.getState().currentTime : 0;
    lastLoadedTrackIdRef.current = currentTrack.id;
    lastQualityRef.current = quality;
    retryTrackIdRef.current = null;
    crossfadeActiveRef.current = false;

    const audio = getActiveAudio();
    const standby = getStandbyAudio();
    if (!audio) return;

    if (standby) {
      standby.pause();
      standby.removeAttribute('src');
    }

    let cancelled = false;
    const isEpisode = currentTrack.slug.startsWith('episode-');

    const loadAndPlay = async () => {
      const store = usePlayerStore.getState();
      store.setLoadingStream(true);
      store.setStreamError(null);

      try {
        let stream: SignedResponse;
        if (
          preloadedRef.current &&
          preloadedRef.current.trackId === currentTrack.id &&
          preloadedRef.current.quality === quality
        ) {
          stream = {
            trackId: currentTrack.id,
            quality,
            format: 'audio',
            url: preloadedRef.current.url,
            expiresAt: '',
            mimeType: 'audio/wav',
          };
          preloadedRef.current = null;
        } else {
          stream = await fetchStreamUrl(currentTrack.id, quality, isEpisode);
        }

        if (cancelled) return;
        store.setEffectiveQuality(stream.quality);

        if (hlsRef.current) {
          hlsRef.current.destroy();
          hlsRef.current = null;
        }

        if (stream.format === 'hls' && Hls.isSupported()) {
          const hls = new Hls({ enableWorker: true });
          hlsRef.current = hls;
          hls.loadSource(stream.url);
          hls.attachMedia(audio);
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (resumeAtSec > 0) audio.currentTime = resumeAtSec;
            if (usePlayerStore.getState().isPlaying) {
              void audio.play().catch(() => usePlayerStore.getState().setIsPlaying(false));
            }
          });
        } else {
          audio.src = stream.url;
          audio.load();
          if (resumeAtSec > 0) {
            audio.currentTime = resumeAtSec;
          }
          if (usePlayerStore.getState().isPlaying) {
            await audio.play().catch(() => {
              usePlayerStore.getState().setIsPlaying(false);
            });
          }
        }

        if (!isEpisode && !sameTrack) {
          recordPlaybackEvent(currentTrack.id, 'PLAY', 0, 0);
        }
      } catch (err) {
        if (!cancelled) {
          store.setStreamError(err instanceof Error ? err.message : 'Unable to load audio stream');
          store.setIsPlaying(false);
        }
      } finally {
        if (!cancelled) {
          store.setLoadingStream(false);
        }
      }
    };

    void loadAndPlay();

    return () => {
      cancelled = true;
    };
  }, [currentTrack, quality]);

  // Sync play/pause, volume, mute, playbackSpeed
  useEffect(() => {
    const audio = getActiveAudio();
    if (!audio || !currentTrack) return;

    audio.volume = isMuted ? 0 : volume;
    audio.playbackRate = playbackSpeed;

    if (isPlaying && audio.paused && audio.src) {
      void audio.play().catch(() => {
        usePlayerStore.getState().setIsPlaying(false);
      });
    } else if (!isPlaying && !audio.paused) {
      audio.pause();
    }
  }, [isPlaying, volume, isMuted, playbackSpeed, currentTrack]);

  // Handle explicit seek requests
  useEffect(() => {
    if (seekRequestSec === null) return;
    const audio = getActiveAudio();
    if (audio && Number.isFinite(seekRequestSec)) {
      audio.currentTime = Math.max(0, seekRequestSec);
    }
    usePlayerStore.getState().clearSeekRequest();
  }, [seekRequestSec]);

  // Media Session API integration
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !currentTrack) {
      return;
    }

    const artworkUrl = resolveAssetUrl(currentTrack.coverUrl || currentTrack.album?.coverUrl);
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist.name,
      album: currentTrack.album?.title || 'Sonora',
      artwork: artworkUrl ? [{ src: artworkUrl, sizes: '512x512', type: 'image/svg+xml' }] : [],
    });

    navigator.mediaSession.setActionHandler('play', () => usePlayerStore.getState().setIsPlaying(true));
    navigator.mediaSession.setActionHandler('pause', () => usePlayerStore.getState().setIsPlaying(false));
    navigator.mediaSession.setActionHandler('previoustrack', () => usePlayerStore.getState().previousTrack());
    navigator.mediaSession.setActionHandler('nexttrack', () => usePlayerStore.getState().nextTrack());
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        usePlayerStore.getState().requestSeek(details.seekTime);
      }
    });
  }, [currentTrack]);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const store = usePlayerStore.getState();
      if (e.code === 'Space') {
        if (!store.currentTrack) return;
        e.preventDefault();
        store.togglePlay();
      } else if (e.key === 'ArrowRight' && store.currentTrack) {
        e.preventDefault();
        store.requestSeek(Math.min(store.duration, store.currentTime + 5));
      } else if (e.key === 'ArrowLeft' && store.currentTrack) {
        e.preventDefault();
        store.requestSeek(Math.max(0, store.currentTime - 5));
      } else if ((e.key === 'm' || e.key === 'M') && !e.metaKey && !e.ctrlKey) {
        store.toggleMute();
      } else if ((e.key === 'q' || e.key === 'Q') && !e.metaKey && !e.ctrlKey) {
        store.togglePanel('queue');
      } else if ((e.key === 'l' || e.key === 'L') && !e.metaKey && !e.ctrlKey) {
        store.togglePanel('lyrics');
      } else if ((e.key === 'f' || e.key === 'F') && !e.metaKey && !e.ctrlKey) {
        store.togglePanel('fullscreen');
      } else if (e.shiftKey && (e.key === 'N' || e.key === 'n')) {
        store.nextTrack();
      } else if (e.shiftKey && (e.key === 'P' || e.key === 'p')) {
        store.previousTrack();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Attach timeupdate, ended, waiting, error handlers on active deck
  useEffect(() => {
    const handleTimeUpdate = () => {
      const audio = getActiveAudio();
      if (!audio) return;
      const dur = Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : usePlayerStore.getState().currentTrack?.durationSec ?? 0;
      const cur = audio.currentTime;
      usePlayerStore.getState().setProgress(cur, dur);

      const remaining = dur - cur;
      const next = usePlayerStore.getState().queue[0];

      // Preload next track for gapless / crossfade
      if (
        next &&
        remaining <= Math.max(5, crossfadeSeconds + 1) &&
        remaining > 0.2 &&
        preloadedRef.current?.trackId !== next.id &&
        !next.slug.startsWith('episode-')
      ) {
        preloadedRef.current = { trackId: next.id, url: '', quality };
        void fetchStreamUrl(next.id, quality, false)
          .then((res) => {
            preloadedRef.current = { trackId: next.id, url: res.url, quality: res.quality };
          })
          .catch(() => {
            preloadedRef.current = null;
          });
      }

      // Crossfade volume ramp
      if (
        crossfadeSeconds > 0 &&
        !crossfadeActiveRef.current &&
        remaining > 0.2 &&
        remaining <= crossfadeSeconds &&
        next &&
        repeatMode !== 'ONE' &&
        preloadedRef.current?.trackId === next.id &&
        preloadedRef.current.url
      ) {
        crossfadeActiveRef.current = true;
        const standby = getStandbyAudio();
        if (standby) {
          standby.src = preloadedRef.current.url;
          standby.volume = 0;
          void standby.play().catch(() => undefined);
          const steps = 10;
          let step = 0;
          const timer = setInterval(() => {
            step++;
            const ratio = Math.min(1, step / steps);
            const targetVol = usePlayerStore.getState().isMuted ? 0 : usePlayerStore.getState().volume;
            audio.volume = targetVol * (1 - ratio);
            standby.volume = targetVol * ratio;
            if (step >= steps) {
              clearInterval(timer);
            }
          }, (crossfadeSeconds * 1000) / steps);
        }
      }
    };

    const handleEnded = () => {
      const store = usePlayerStore.getState();
      if (store.currentTrack && !store.currentTrack.slug.startsWith('episode-')) {
        recordPlaybackEvent(store.currentTrack.id, 'COMPLETE', store.duration, store.duration);
      }
      store.nextTrack();
    };

    const handleWaiting = () => usePlayerStore.getState().setBuffering(true);
    const handlePlaying = () => usePlayerStore.getState().setBuffering(false);

    const handleError = () => {
      const store = usePlayerStore.getState();
      const track = store.currentTrack;
      if (!track) return;
      if (retryTrackIdRef.current !== track.id) {
        retryTrackIdRef.current = track.id;
        lastLoadedTrackIdRef.current = null;
        void fetchStreamUrl(track.id, store.quality, track.slug.startsWith('episode-'))
          .then((res) => {
            const audio = getActiveAudio();
            if (audio) {
              audio.src = res.url;
              audio.currentTime = store.currentTime;
              if (store.isPlaying) void audio.play().catch(() => undefined);
            }
          })
          .catch(() => {
            store.setStreamError('Stream interrupted. Click play to retry.');
            store.setIsPlaying(false);
          });
      } else {
        store.setStreamError('Unable to play this audio track.');
        store.setIsPlaying(false);
      }
    };

    const decks = [deckARef.current, deckBRef.current];
    for (const deck of decks) {
      if (!deck) continue;
      deck.addEventListener('timeupdate', handleTimeUpdate);
      deck.addEventListener('ended', handleEnded);
      deck.addEventListener('waiting', handleWaiting);
      deck.addEventListener('playing', handlePlaying);
      deck.addEventListener('canplay', handlePlaying);
      deck.addEventListener('error', handleError);
    }

    return () => {
      for (const deck of decks) {
        if (!deck) continue;
        deck.removeEventListener('timeupdate', handleTimeUpdate);
        deck.removeEventListener('ended', handleEnded);
        deck.removeEventListener('waiting', handleWaiting);
        deck.removeEventListener('playing', handlePlaying);
        deck.removeEventListener('canplay', handlePlaying);
        deck.removeEventListener('error', handleError);
      }
    };
  }, [crossfadeSeconds, quality, repeatMode, queue]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      hlsRef.current?.destroy();
    };
  }, []);

  return (
    <div className="hidden" aria-hidden="true">
      <audio ref={deckARef} preload="auto" />
      <audio ref={deckBRef} preload="auto" />
    </div>
  );
}
