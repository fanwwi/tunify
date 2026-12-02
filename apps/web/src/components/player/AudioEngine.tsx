'use client';

import { useEffect, useRef } from 'react';
import { usePlayerStore } from '@/store/player-store';
import { useAuthStore } from '@/store/auth-store';
import { apiFetch } from '@/lib/api';
import { getGlobalAudioElement, getTrackPlayableUrl } from '@/lib/audio-singleton';

export function AudioEngine() {
  const lastTrackedPlayIdRef = useRef<string | null>(null);
  const lastSavedStateRef = useRef<number>(0);
  const restoredPositionRef = useRef<boolean>(false);

  const {
    currentTrack,
    isPlaying,
    volume,
    muted,
    seekRequest,
    repeatMode,
    shuffle,
    contextType,
    contextId,
    setPlaying,
    setBuffering,
    setError,
    setProgress,
    clearSeekRequest,
    nextTrack,
    prevTrack,
    togglePlay,
    toggleMute,
    toggleQueueOpen,
    requestSeek,
  } = usePlayerStore();

  const { user } = useAuthStore();

  // Attach persistent event listeners ONCE to the global singleton audio element
  useEffect(() => {
    const audio = getGlobalAudioElement();
    if (!audio) return;

    const updateMediaSessionPosition = () => {
      if (
        typeof navigator === 'undefined' ||
        !('mediaSession' in navigator) ||
        !('setPositionState' in navigator.mediaSession)
      ) {
        return;
      }
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
      const pos = Number.isFinite(audio.currentTime) ? Math.min(audio.currentTime, dur) : 0;
      if (dur > 0) {
        try {
          navigator.mediaSession.setPositionState({
            duration: dur,
            playbackRate: audio.playbackRate || 1,
            position: pos,
          });
        } catch {
          // ignore browsers that reject transient values
        }
      }
    };

    const onWaiting = () => usePlayerStore.getState().setBuffering(true);
    const onCanPlay = () => usePlayerStore.getState().setBuffering(false);
    const onPlaying = () => {
      const s = usePlayerStore.getState();
      s.setBuffering(false);
      s.setError(null);
      if (!s.isPlaying) s.setPlaying(true);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing';
      }
      updateMediaSessionPosition();
    };
    const onPause = () => {
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'paused';
      }
      // Keep store synced if OS/Bluetooth headphones paused playback externally
      const s = usePlayerStore.getState();
      if (!audio.ended && s.isPlaying) {
        s.setPlaying(false);
      }
    };
    const onTimeUpdate = () => {
      usePlayerStore.getState().setProgress(audio.currentTime, audio.duration);
      updateMediaSessionPosition();
    };
    const onLoadedMetadata = () => {
      const s = usePlayerStore.getState();
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        s.setProgress(audio.currentTime, audio.duration);
        // Restore saved playback position once after page reload
        if (!restoredPositionRef.current && s.currentTime > 1 && s.currentTime < audio.duration - 2) {
          restoredPositionRef.current = true;
          try {
            audio.currentTime = s.currentTime;
          } catch {
            // ignore
          }
        }
        updateMediaSessionPosition();
      }
    };
    const onEnded = () => {
      const s = usePlayerStore.getState();
      if (s.currentTrack) {
        apiFetch('/playback/event', {
          method: 'POST',
          body: JSON.stringify({
            trackId: s.currentTrack.id,
            eventType: 'COMPLETE',
            durationPlayed: Math.round(audio.duration || s.currentTrack.duration),
            positionMs: Math.round((audio.duration || s.currentTrack.duration) * 1000),
          }),
        }).catch(() => {});
      }
      s.nextTrack();
    };
    const onError = () => {
      const mediaErr = audio.error;
      let msg = 'Audio stream unavailable. Try another track or external link.';
      if (mediaErr?.code === 2) msg = 'Network interrupted while streaming.';
      else if (mediaErr?.code === 3) msg = 'Audio decoding error.';
      else if (mediaErr?.code === 4) msg = 'Unsupported audio format or missing source.';
      const s = usePlayerStore.getState();
      s.setError(msg);
      s.setPlaying(false);
    };

    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('canplay', onCanPlay);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    // Mobile & tab lifecycle handling — never pause when tab goes hidden!
    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        const s = usePlayerStore.getState();
        s.setProgress(audio.currentTime, audio.duration);
        if (!audio.paused && !s.isPlaying) s.setPlaying(true);
        if (audio.paused && s.isPlaying && !s.isBuffering) s.setPlaying(false);
        updateMediaSessionPosition();
      }
    };

    const onOnline = () => {
      const s = usePlayerStore.getState();
      if (s.error && s.currentTrack && s.isPlaying) {
        audio.load();
        audio.play().catch(() => {});
      }
    };

    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);
    window.addEventListener('pageshow', onVisibilityOrFocus);
    window.addEventListener('online', onOnline);

    return () => {
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('canplay', onCanPlay);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
      window.removeEventListener('pageshow', onVisibilityOrFocus);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  // Load track URL into singleton audio element when track changes
  useEffect(() => {
    const audio = getGlobalAudioElement();
    if (!audio || !currentTrack) return;

    const playableUrl = getTrackPlayableUrl(currentTrack);
    if (!playableUrl) {
      audio.pause();
      setPlaying(false);
      setBuffering(false);
      setError('Catalog metadata entry — open external provider link for full playback.');
      return;
    }

    const isSameTrack = window.__SONORA_AUDIO_TRACK_ID__ === currentTrack.id;
    if (!isSameTrack || audio.src !== playableUrl) {
      window.__SONORA_AUDIO_TRACK_ID__ = currentTrack.id;
      restoredPositionRef.current = !isPlaying ? false : true;
      audio.src = playableUrl;
      audio.load();
    }

    if (isPlaying) {
      setBuffering(true);
      audio
        .play()
        .then(() => {
          setError(null);
          if (lastTrackedPlayIdRef.current !== currentTrack.id) {
            lastTrackedPlayIdRef.current = currentTrack.id;
            apiFetch('/playback/event', {
              method: 'POST',
              body: JSON.stringify({
                trackId: currentTrack.id,
                eventType: 'PLAY',
                positionMs: Math.round((audio.currentTime || 0) * 1000),
                contextType,
                contextId: contextId || undefined,
              }),
            }).catch(() => {});
          }
        })
        .catch((err) => {
          if ((err as Error).name !== 'AbortError') {
            setPlaying(false);
            setBuffering(false);
            setError('Tap play to start audio playback.');
          }
        });
    }
  }, [currentTrack?.id, currentTrack?.audioUrl, currentTrack?.previewUrl]);

  // Play / Pause synchronization
  useEffect(() => {
    const audio = getGlobalAudioElement();
    if (!audio || !currentTrack) return;
    const playableUrl = getTrackPlayableUrl(currentTrack);
    if (!playableUrl) return;

    if (isPlaying) {
      if (audio.paused) {
        audio
          .play()
          .then(() => setError(null))
          .catch((err) => {
            if ((err as Error).name !== 'AbortError') {
              setPlaying(false);
              setError('Tap play to start audio.');
            }
          });
      }
    } else if (!audio.paused) {
      audio.pause();
    }
  }, [isPlaying]);

  // Volume & Mute sync
  useEffect(() => {
    const audio = getGlobalAudioElement();
    if (!audio) return;
    audio.volume = muted ? 0 : volume;
    audio.muted = muted;
  }, [volume, muted]);

  // Seek requests
  useEffect(() => {
    const audio = getGlobalAudioElement();
    if (!audio || seekRequest === null) return;
    if (Number.isFinite(seekRequest)) {
      try {
        audio.currentTime = seekRequest;
      } catch {
        // ignore
      }
    }
    clearSeekRequest();
  }, [seekRequest, clearSeekRequest]);

  // Full Media Session API for Lock Screen, Notification Controls & Bluetooth Headphones
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !currentTrack) {
      return;
    }
    const audio = getGlobalAudioElement();
    const artworkSrc = currentTrack.coverUrl || '/icons/icon-512.png';
    const artwork = [
      { src: artworkSrc, sizes: '96x96', type: 'image/jpeg' },
      { src: artworkSrc, sizes: '192x192', type: 'image/jpeg' },
      { src: artworkSrc, sizes: '512x512', type: 'image/jpeg' },
    ];

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title:
          currentTrack.playbackAvailability === 'PREVIEW_ONLY'
            ? `${currentTrack.title} (30s Preview)`
            : currentTrack.title,
        artist: currentTrack.artist.name,
        album: currentTrack.album?.title || 'TUNIFY',
        artwork,
      });

      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

      navigator.mediaSession.setActionHandler('play', () => {
        audio?.play().catch(() => {});
        setPlaying(true);
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        audio?.pause();
        setPlaying(false);
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => prevTrack());
      navigator.mediaSession.setActionHandler('nexttrack', () => nextTrack());
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        const offset = details.seekOffset || 10;
        const pos = Math.max(0, (audio?.currentTime || 0) - offset);
        requestSeek(pos);
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        const offset = details.seekOffset || 10;
        const maxDur = audio?.duration || currentTrack.duration || 0;
        const pos = Math.min(maxDur, (audio?.currentTime || 0) + offset);
        requestSeek(pos);
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          requestSeek(details.seekTime);
        }
      });
      navigator.mediaSession.setActionHandler('stop', () => {
        audio?.pause();
        setPlaying(false);
        requestSeek(0);
      });
    } catch {
      // ignore partial browser implementations
    }
  }, [currentTrack, isPlaying, setPlaying, prevTrack, nextTrack, requestSeek]);

  // Global keyboard shortcuts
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

      if (e.code === 'Space') {
        if (usePlayerStore.getState().currentTrack) {
          e.preventDefault();
          togglePlay();
        }
      } else if (e.code === 'ArrowRight' && e.shiftKey) {
        e.preventDefault();
        nextTrack();
      } else if (e.code === 'ArrowLeft' && e.shiftKey) {
        e.preventDefault();
        prevTrack();
      } else if (e.code === 'ArrowRight') {
        const s = usePlayerStore.getState();
        if (s.currentTrack) {
          e.preventDefault();
          requestSeek(Math.min(s.duration || s.currentTrack.duration, s.currentTime + 5));
        }
      } else if (e.code === 'ArrowLeft') {
        const s = usePlayerStore.getState();
        if (s.currentTrack) {
          e.preventDefault();
          requestSeek(Math.max(0, s.currentTime - 5));
        }
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key.toLowerCase() === 'q') {
        toggleQueueOpen();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay, nextTrack, prevTrack, requestSeek, toggleMute, toggleQueueOpen]);

  // Persist playback state to PostgreSQL for cross-device sync
  useEffect(() => {
    if (!user || !currentTrack) return;
    const now = Date.now();
    if (now - lastSavedStateRef.current < 15000) return;
    lastSavedStateRef.current = now;

    apiFetch('/playback/state', {
      method: 'PUT',
      body: JSON.stringify({
        lastTrackId: currentTrack.id,
        lastPositionSec: usePlayerStore.getState().currentTime,
        volume,
        repeatMode,
        shuffle,
      }),
    }).catch(() => {});
  }, [user?.id, currentTrack?.id, volume, repeatMode, shuffle]);

  return null;
}
