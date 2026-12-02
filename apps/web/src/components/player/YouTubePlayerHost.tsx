'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Maximize2, Minimize2, Sparkles } from 'lucide-react';
import { usePlayerStore } from '@/store/player-store';
import { useAuthStore } from '@/store/auth-store';
import { apiFetch } from '@/lib/api';

interface YTPlayerInstance {
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  cueVideoById: (videoId: string, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          videoId?: string;
          width?: string | number;
          height?: string | number;
          playerVars?: Record<string, number | string>;
          events?: {
            onReady?: (event: { target: YTPlayerInstance }) => void;
            onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
            onError?: (event: { data: number }) => void;
          };
        },
      ) => YTPlayerInstance;
      PlayerState?: {
        UNSTARTED: number;
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.head.appendChild(tag);
    }
  });

  return ytApiPromise;
}

/**
 * Official YouTube IFrame Player API Host.
 * Always keeps the YouTube player genuinely visible and unobstructed with official controls
 * and attribution — never hidden, never audio-only, never 0x0 or opacity:0.
 * Transitions seamlessly between the compact bottom-right dock and expanded theater mode
 * without remounting or interrupting playback.
 */
export function YouTubePlayerHost() {
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const loadedVideoIdRef = useRef<string | null>(null);
  const lastSavedStateRef = useRef<number>(0);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const wasPlayingBeforeHideRef = useRef<boolean>(false);
  const [apiReady, setApiReady] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);

  const {
    currentSong,
    isPlaying,
    volume,
    muted,
    seekRequest,
    repeatMode,
    shuffle,
    smartShuffleActive,
    smartShuffleMode,
    fullScreenOpen,
    fullScreenTab,
    queueOpen,
    lyricsOpen,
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
    openFullScreen,
    closeFullScreen,
  } = usePlayerStore();

  const { user } = useAuthStore();

  // Load official YouTube IFrame Player API script once
  useEffect(() => {
    let active = true;
    loadYouTubeIframeApi().then(() => {
      if (active) setApiReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Initialize official YT.Player once a song is active and API is loaded
  useEffect(() => {
    if (!apiReady || !currentSong || !playerContainerRef.current || playerRef.current) return;
    if (!window.YT?.Player) return;

    const mountEl = document.createElement('div');
    mountEl.style.width = '100%';
    mountEl.style.height = '100%';
    playerContainerRef.current.innerHTML = '';
    playerContainerRef.current.appendChild(mountEl);

    loadedVideoIdRef.current = currentSong.videoId;

    const player = new window.YT.Player(mountEl, {
      videoId: currentSong.videoId,
      width: '100%',
      height: '100%',
      playerVars: {
        autoplay: isPlaying ? 1 : 0,
        controls: 1, // Keep official YouTube player controls intact
        rel: 0,
        playsinline: 1,
        enablejsapi: 1,
        ...(typeof window !== 'undefined' ? { origin: window.location.origin } : {}),
      },
      events: {
        onReady: (event) => {
          setPlayerReady(true);
          const s = usePlayerStore.getState();
          event.target.setVolume(Math.round(s.volume * 100));
          if (s.muted) event.target.mute();
          // Restore saved position if reopening app/PWA mid-track
          if (s.currentTime > 2 && s.currentTime < (s.duration || s.currentSong?.durationSec || 99999) - 3) {
            try {
              event.target.seekTo(s.currentTime, true);
            } catch {
              // ignore
            }
          }
          if (s.isPlaying) {
            event.target.playVideo();
          }
        },
        onStateChange: (event) => {
          const state = event.data;
          const s = usePlayerStore.getState();
          // YT.PlayerState: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
          if (state === 1) {
            s.setBuffering(false);
            s.setError(null);
            if (!s.isPlaying) s.setPlaying(true);
            const dur = event.target.getDuration?.() || s.currentSong?.durationSec || 0;
            const cur = event.target.getCurrentTime?.() || 0;
            s.setProgress(cur, dur);
          } else if (state === 2) {
            s.setBuffering(false);
            if (s.isPlaying) s.setPlaying(false);
          } else if (state === 3) {
            s.setBuffering(true);
          } else if (state === 0) {
            // Video ended naturally -> record COMPLETE and advance
            if (s.currentSong) {
              const dur = Math.round(event.target.getDuration?.() || s.currentSong.durationSec || 0);
              apiFetch('/playback/event', {
                method: 'POST',
                body: JSON.stringify({
                  videoId: s.currentSong.videoId,
                  eventType: 'COMPLETE',
                  durationPlayed: dur,
                  durationMs: dur * 1000,
                  positionMs: dur * 1000,
                  title: s.currentSong.title,
                  artist: s.currentSong.artist,
                  channelId: s.currentSong.channelId,
                  genre: s.currentSong.genre || undefined,
                  countryCode: s.currentSong.countryCode || undefined,
                  language: s.currentSong.language || undefined,
                  contextType: s.contextType,
                  smartShuffleMode: s.smartShuffleActive ? s.smartShuffleMode : undefined,
                }),
              }).catch(() => {});
            }
            s.nextTrack(false);
          }
        },
        onError: (event) => {
          const s = usePlayerStore.getState();
          const code = event.data;
          let msg = 'This YouTube video cannot be played right now.';
          if (code === 101 || code === 150) {
            msg = 'The video owner restricted embedded playback. Open on YouTube or skip to next.';
          } else if (code === 100) {
            msg = 'This video is no longer available on YouTube.';
          }
          s.setError(msg);
          s.setPlaying(false);
        },
      },
    });

    playerRef.current = player;
  }, [apiReady, Boolean(currentSong)]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      try {
        playerRef.current?.destroy();
      } catch {
        // ignore
      }
      playerRef.current = null;
      loadedVideoIdRef.current = null;
    };
  }, []);

  // Load new video when currentSong changes
  useEffect(() => {
    if (!playerReady || !playerRef.current || !currentSong) return;
    if (loadedVideoIdRef.current !== currentSong.videoId) {
      loadedVideoIdRef.current = currentSong.videoId;
      try {
        if (isPlaying) {
          playerRef.current.loadVideoById(currentSong.videoId, 0);
        } else {
          playerRef.current.cueVideoById(currentSong.videoId, 0);
        }
      } catch {
        // ignore transient player init errors
      }
    }
  }, [currentSong?.videoId, playerReady]);

  // Play / Pause sync
  useEffect(() => {
    if (!playerReady || !playerRef.current || !currentSong) return;
    try {
      const ytState = playerRef.current.getPlayerState?.();
      if (isPlaying && ytState !== 1 && ytState !== 3) {
        playerRef.current.playVideo();
      } else if (!isPlaying && ytState === 1) {
        playerRef.current.pauseVideo();
      }
    } catch {
      // ignore
    }
  }, [isPlaying, playerReady, currentSong?.videoId]);

  // Volume & Mute sync
  useEffect(() => {
    if (!playerReady || !playerRef.current) return;
    try {
      playerRef.current.setVolume(Math.round(volume * 100));
      if (muted || volume === 0) {
        playerRef.current.mute();
      } else {
        playerRef.current.unMute();
      }
    } catch {
      // ignore
    }
  }, [volume, muted, playerReady]);

  // Seek sync
  useEffect(() => {
    if (!playerReady || !playerRef.current || seekRequest === null) return;
    try {
      playerRef.current.seekTo(seekRequest, true);
    } catch {
      // ignore
    }
    clearSeekRequest();
  }, [seekRequest, playerReady, clearSeekRequest]);

  // Poll current playback time for scrubber & synchronized LRC lyrics
  useEffect(() => {
    if (!playerReady || !currentSong) return;
    const interval = setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      try {
        const state = p.getPlayerState?.();
        if (state === 1 || state === 2) {
          const cur = p.getCurrentTime?.() || 0;
          const dur = p.getDuration?.() || currentSong.durationSec || 0;
          usePlayerStore.getState().setProgress(cur, dur);
        }
      } catch {
        // ignore
      }
    }, 450);
    return () => clearInterval(interval);
  }, [playerReady, currentSong?.videoId]);

  // Enhanced Media Session API (Lock Screen, Notification Shade, Bluetooth/Headphones)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !currentSong) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentSong.title,
        artist: currentSong.artist,
        album: 'TUNIFY',
        artwork: [
          { src: currentSong.thumbnailUrl, sizes: '128x128', type: 'image/jpeg' },
          { src: currentSong.thumbnailUrl, sizes: '256x256', type: 'image/jpeg' },
          { src: currentSong.thumbnailUrl, sizes: '480x360', type: 'image/jpeg' },
          { src: currentSong.thumbnailUrl, sizes: '512x512', type: 'image/jpeg' },
        ],
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

      const setHandler = (
        action: MediaSessionAction,
        handler: MediaSessionActionHandler | null,
      ) => {
        try {
          navigator.mediaSession.setActionHandler(action, handler);
        } catch {
          // unsupported action on this browser
        }
      };

      setHandler('play', () => {
        setPlaying(true);
        try {
          playerRef.current?.playVideo();
        } catch {
          // ignore
        }
      });
      setHandler('pause', () => {
        setPlaying(false);
        try {
          playerRef.current?.pauseVideo();
        } catch {
          // ignore
        }
      });
      setHandler('stop', () => {
        setPlaying(false);
        try {
          playerRef.current?.pauseVideo();
        } catch {
          // ignore
        }
      });
      setHandler('previoustrack', () => prevTrack());
      setHandler('nexttrack', () => nextTrack(true));
      setHandler('seekbackward', (details) => {
        const s = usePlayerStore.getState();
        const offset = details.seekOffset || 10;
        requestSeek(Math.max(0, s.currentTime - offset));
      });
      setHandler('seekforward', (details) => {
        const s = usePlayerStore.getState();
        const offset = details.seekOffset || 10;
        const dur = s.duration || s.currentSong?.durationSec || 0;
        requestSeek(Math.min(dur, s.currentTime + offset));
      });
      setHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          requestSeek(details.seekTime);
        }
      });
    } catch {
      // ignore
    }
  }, [currentSong, isPlaying, setPlaying, prevTrack, nextTrack, requestSeek]);

  // Keep Media Session position state in sync for lock screen scrubber
  useEffect(() => {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      typeof navigator.mediaSession.setPositionState !== 'function' ||
      !currentSong
    ) {
      return;
    }
    const updatePosition = () => {
      const s = usePlayerStore.getState();
      const dur = s.duration || s.currentSong?.durationSec || 0;
      if (dur > 0 && Number.isFinite(dur)) {
        try {
          navigator.mediaSession.setPositionState({
            duration: dur,
            playbackRate: 1,
            position: Math.min(Math.max(0, s.currentTime), dur),
          });
        } catch {
          // ignore
        }
      }
    };
    updatePosition();
    const timer = window.setInterval(updatePosition, 2000);
    return () => window.clearInterval(timer);
  }, [currentSong?.videoId, isPlaying]);

  // Screen Wake Lock while actively playing on mobile/PWA + clean background/foreground sync
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const acquireWakeLock = async () => {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (!nav.wakeLock || !usePlayerStore.getState().isPlaying || document.visibilityState !== 'visible') {
        return;
      }
      try {
        if (!wakeLockRef.current) {
          wakeLockRef.current = await nav.wakeLock.request('screen');
        }
      } catch {
        // browser denied wake lock (e.g., low battery mode)
      }
    };

    const releaseWakeLock = async () => {
      if (wakeLockRef.current) {
        try {
          await wakeLockRef.current.release();
        } catch {
          // ignore
        }
        wakeLockRef.current = null;
      }
    };

    if (isPlaying && currentSong) {
      void acquireWakeLock();
    } else {
      void releaseWakeLock();
    }

    const onVisibilityChange = () => {
      const s = usePlayerStore.getState();
      if (document.visibilityState === 'hidden') {
        wasPlayingBeforeHideRef.current = s.isPlaying;
        void releaseWakeLock();
        // Sync current time so state is preserved if OS suspends tab
        const cur = playerRef.current?.getCurrentTime?.();
        const dur = playerRef.current?.getDuration?.();
        if (typeof cur === 'number' && Number.isFinite(cur)) {
          s.setProgress(cur, dur);
        }
      } else if (document.visibilityState === 'visible') {
        // When returning from background, smoothly resume if mobile browser paused YouTube IFrame
        if (wasPlayingBeforeHideRef.current && s.currentSong && playerRef.current) {
          try {
            const ytState = playerRef.current.getPlayerState?.();
            if (ytState !== 1 && ytState !== 3) {
              playerRef.current.playVideo();
              s.setPlaying(true);
            }
          } catch {
            // ignore
          }
          void acquireWakeLock();
        }
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      void releaseWakeLock();
    };
  }, [isPlaying, currentSong?.videoId]);

  // Keyboard shortcuts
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
      if (e.code === 'Space' && usePlayerStore.getState().currentSong) {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowRight' && e.shiftKey) {
        e.preventDefault();
        nextTrack(true);
      } else if (e.code === 'ArrowLeft' && e.shiftKey) {
        e.preventDefault();
        prevTrack();
      } else if (e.code === 'ArrowRight') {
        const s = usePlayerStore.getState();
        if (s.currentSong) {
          e.preventDefault();
          requestSeek(Math.min(s.duration || s.currentSong.durationSec || 0, s.currentTime + 5));
        }
      } else if (e.code === 'ArrowLeft') {
        const s = usePlayerStore.getState();
        if (s.currentSong) {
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

  // Sync playback preferences periodically
  useEffect(() => {
    if (!user || !currentSong) return;
    const now = Date.now();
    if (now - lastSavedStateRef.current < 20000) return;
    lastSavedStateRef.current = now;
    apiFetch('/playback/state', {
      method: 'PUT',
      body: JSON.stringify({
        lastVideoId: currentSong.videoId,
        lastPositionSec: usePlayerStore.getState().currentTime,
        volume,
        repeatMode,
        shuffle,
        smartShuffleMode,
      }),
    }).catch(() => {});
  }, [user?.id, currentSong?.videoId, volume, repeatMode, shuffle, smartShuffleMode]);

  if (!currentSong) return null;

  // Position smoothly: either centered inside FullScreenPlayer or docked visibly above PlayerBar
  // IMPORTANT: Even when fullScreenTab === 'lyrics', we keep the official YouTube video visibly docked
  // in the top corner (never hidden, never display:none, never opacity:0!).
  const isTheaterMode = fullScreenOpen && fullScreenTab === 'player';
  const isLyricsCornerMode = fullScreenOpen && fullScreenTab === 'lyrics';

  const containerPositionClass = isTheaterMode
    ? 'fixed z-[55] left-1/2 -translate-x-1/2 top-[68px] sm:top-[76px] w-[min(94vw,760px)]'
    : isLyricsCornerMode
      ? 'fixed z-[55] right-2 sm:right-4 top-[62px] sm:top-[72px] w-[200px] sm:w-[256px]'
      : `fixed z-40 bottom-[126px] md:bottom-[96px] ${
          queueOpen || lyricsOpen ? 'right-2 lg:right-[400px]' : 'right-2 md:right-5'
        } w-[200px] min-[380px]:w-[228px] sm:w-[272px] md:w-[300px]`;

  return (
    <div
      className={`${containerPositionClass} transition-all duration-300 rounded-2xl bg-[#140D20] shadow-[0_12px_40px_rgba(9,7,16,0.9)] overflow-hidden`}
    >
      {/* Compact Outer Header — Never overlays the YouTube video viewport */}
      <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 bg-[#100A19] text-[10px]">
        <div className="flex items-center gap-1.5 min-w-0 leading-none">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
          <span className="font-medium text-[#F7F4FF] truncate">YouTube</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <a
            href={currentSong.youtubeUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Watch on YouTube"
            className="p-1 rounded text-[#A196B5] hover:text-[#D8B4FE] hover:bg-white/[0.06] inline-flex items-center gap-1 leading-none transition"
          >
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
          <button
            type="button"
            onClick={() => (fullScreenOpen ? closeFullScreen() : openFullScreen('player'))}
            title={fullScreenOpen ? 'Dock player' : 'Expand theater mode'}
            className="p-1 rounded text-[#A196B5] hover:text-white hover:bg-white/[0.06] inline-flex items-center justify-center transition"
          >
            {fullScreenOpen ? (
              <Minimize2 className="w-3 h-3" />
            ) : (
              <Maximize2 className="w-3 h-3" />
            )}
          </button>
        </div>
      </div>

      {/* Unobstructed Official 16:9 YouTube IFrame Viewport */}
      <div className="relative w-full aspect-video bg-black">
        <div ref={playerContainerRef} className="w-full h-full" />
      </div>
    </div>
  );
}
