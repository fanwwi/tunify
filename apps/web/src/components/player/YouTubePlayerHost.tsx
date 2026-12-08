'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Maximize2, Minimize2, PictureInPicture2 } from 'lucide-react';
import { usePlayerStore } from '@/store/player-store';
import { useAuthStore } from '@/store/auth-store';
import { useLocaleStore } from '@/store/locale-store';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api';

interface DocumentPictureInPictureApi {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
  window?: Window | null;
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPictureApi;
  }
}

interface YTPlayerInstance {
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  cueVideoById: (videoId: string, startSeconds?: number) => void;
  loadPlaylist: (
    playlist: string[] | { list?: string; listType?: string; index?: number; startSeconds?: number },
    index?: number,
    startSeconds?: number,
  ) => void;
  cuePlaylist: (
    playlist: string[] | { list?: string; listType?: string; index?: number; startSeconds?: number },
    index?: number,
    startSeconds?: number,
  ) => void;
  playVideoAt: (index: number) => void;
  nextVideo: () => void;
  previousVideo: () => void;
  setLoop: (loopPlaylists: boolean) => void;
  setShuffle: (shufflePlaylist: boolean) => void;
  getPlaylist: () => string[] | null;
  getPlaylistIndex: () => number;
  getVideoData: () => { video_id?: string; title?: string; author?: string };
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
  const playerDockSlotRef = useRef<HTMLDivElement | null>(null);
  const playerViewportRef = useRef<HTMLDivElement | null>(null);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const loadedVideoIdRef = useRef<string | null>(null);
  const loadedPlaylistSigRef = useRef<string>('');
  const loadedPlaylistCountRef = useRef<number>(0);
  const transitioningUntilRef = useRef<number>(0);
  const consecutiveErrorsRef = useRef<number>(0);
  const lastSavedStateRef = useRef<number>(0);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const wasPlayingBeforeHideRef = useRef<boolean>(false);
  const lastPlayingAtRef = useRef<number>(0);
  const pipWindowRef = useRef<Window | null>(null);
  const [apiReady, setApiReady] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [inPip, setInPip] = useState(false);
  const [fsSlotRect, setFsSlotRect] = useState<{
    top: number;
    left: number;
    width: number;
    clipTop: number;
  } | null>(null);
  const [fsScrolling, setFsScrolling] = useState(false);

  const {
    currentSong,
    queue,
    queueIndex,
    isPlaying,
    volume,
    muted,
    seekRequest,
    repeatMode,
    shuffle,
    smartShuffleActive,
    smartShuffleMode,
    fullScreenOpen,
    queueOpen,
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
  const locale = useLocaleStore((s) => s.locale);
  const { toast } = useToast();

  // Restore viewport DOM back into the main page slot when leaving Document PiP
  const restoreFromPip = useCallback(() => {
    if (playerDockSlotRef.current && playerViewportRef.current) {
      if (playerViewportRef.current.parentElement !== playerDockSlotRef.current) {
        playerDockSlotRef.current.appendChild(playerViewportRef.current);
      }
    }
    pipWindowRef.current = null;
    setInPip(false);
  }, []);

  // Toggle compact Picture-in-Picture (Document PiP on Desktop Chrome/Edge; Fullscreen->PiP on Mobile)
  const handleTogglePiP = useCallback(async () => {
    if (typeof window === 'undefined') return;

    // If Document PiP window is already open, close it and restore
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
      restoreFromPip();
      return;
    }

    // 1. Desktop Chrome / Edge: Real compact Document Picture-in-Picture mini-window
    if (window.documentPictureInPicture?.requestWindow && playerViewportRef.current) {
      try {
        const pipWin = await window.documentPictureInPicture.requestWindow({
          width: 300,
          height: 214,
        });
        pipWindowRef.current = pipWin;
        setInPip(true);

        const doc = pipWin.document;
        doc.title = 'TUNIFY Mini Player';
        doc.body.style.margin = '0';
        doc.body.style.padding = '0';
        doc.body.style.background = '#0E0917';
        doc.body.style.color = '#F7F4FF';
        doc.body.style.fontFamily = 'system-ui, -apple-system, sans-serif';
        doc.body.style.display = 'flex';
        doc.body.style.flexDirection = 'column';
        doc.body.style.height = '100vh';
        doc.body.style.overflow = 'hidden';

        const videoWrap = doc.createElement('div');
        videoWrap.style.width = '100%';
        videoWrap.style.flex = '1 1 auto';
        videoWrap.style.minHeight = '140px';
        videoWrap.style.background = '#000';
        videoWrap.appendChild(playerViewportRef.current);
        doc.body.appendChild(videoWrap);

        // Ultra-slim control strip underneath the visible YouTube player
        const bar = doc.createElement('div');
        bar.style.display = 'flex';
        bar.style.alignItems = 'center';
        bar.style.justifyContent = 'space-between';
        bar.style.gap = '8px';
        bar.style.padding = '6px 10px';
        bar.style.background = '#140D20';
        bar.style.borderTop = '1px solid rgba(255,255,255,0.08)';
        bar.style.flexShrink = '0';

        const meta = doc.createElement('div');
        meta.style.minWidth = '0';
        meta.style.flex = '1';
        const titleEl = doc.createElement('div');
        titleEl.style.fontSize = '11px';
        titleEl.style.fontWeight = '600';
        titleEl.style.whiteSpace = 'nowrap';
        titleEl.style.overflow = 'hidden';
        titleEl.style.textOverflow = 'ellipsis';
        const artistEl = doc.createElement('div');
        artistEl.style.fontSize = '10px';
        artistEl.style.color = '#A196B5';
        artistEl.style.whiteSpace = 'nowrap';
        artistEl.style.overflow = 'hidden';
        artistEl.style.textOverflow = 'ellipsis';
        meta.appendChild(titleEl);
        meta.appendChild(artistEl);

        const controls = doc.createElement('div');
        controls.style.display = 'flex';
        controls.style.alignItems = 'center';
        controls.style.gap = '4px';

        const makeBtn = (label: string, onClick: () => void, primary = false) => {
          const btn = doc.createElement('button');
          btn.textContent = label;
          btn.style.border = 'none';
          btn.style.cursor = 'pointer';
          btn.style.borderRadius = '999px';
          btn.style.width = primary ? '28px' : '24px';
          btn.style.height = primary ? '28px' : '24px';
          btn.style.fontSize = '11px';
          btn.style.display = 'inline-flex';
          btn.style.alignItems = 'center';
          btn.style.justifyContent = 'center';
          btn.style.background = primary ? '#7C3AED' : 'rgba(255,255,255,0.08)';
          btn.style.color = '#F7F4FF';
          btn.addEventListener('click', onClick);
          return btn;
        };

        const prevBtn = makeBtn('⏮', () => usePlayerStore.getState().prevTrack());
        const playBtn = makeBtn('▶', () => usePlayerStore.getState().togglePlay(), true);
        const nextBtn = makeBtn('⏭', () => usePlayerStore.getState().nextTrack(true));
        controls.appendChild(prevBtn);
        controls.appendChild(playBtn);
        controls.appendChild(nextBtn);

        bar.appendChild(meta);
        bar.appendChild(controls);
        doc.body.appendChild(bar);

        const syncBar = () => {
          const s = usePlayerStore.getState();
          titleEl.textContent = s.currentSong?.title || 'TUNIFY';
          artistEl.textContent = s.currentSong?.artist || '';
          playBtn.textContent = s.isPlaying ? '⏸' : '▶';
        };
        syncBar();
        const unsub = usePlayerStore.subscribe(syncBar);

        pipWin.addEventListener('pagehide', () => {
          unsub();
          restoreFromPip();
        });
        return;
      } catch {
        restoreFromPip();
      }
    }

    // 2. Mobile / Safari / Firefox: Trigger fullscreen on YouTube player for native OS Picture-in-Picture
    const iframe = playerContainerRef.current?.querySelector('iframe') as
      | (HTMLIFrameElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;

    let enteredFs = false;
    if (iframe) {
      try {
        if (typeof iframe.requestFullscreen === 'function') {
          await iframe.requestFullscreen();
          enteredFs = true;
        } else if (typeof iframe.webkitRequestFullscreen === 'function') {
          await iframe.webkitRequestFullscreen();
          enteredFs = true;
        }
      } catch {
        // Mobile Safari often requires tapping inside the YouTube player itself for fullscreen
      }
    }

    if (!enteredFs && !fullScreenOpen) {
      openFullScreen();
    }

    const msg =
      locale === 'ru'
        ? 'Открой видео на весь экран и сверни браузер — затем сдвинь окошко PiP к краю экрана, оно станет тонкой полоской, а музыка продолжит играть.'
        : locale === 'ky'
          ? 'Видеону толук экранга ачып, браузерден чыгыңыз — PiP терезесин экрандын четине жылдырып кичирейтсеңиз, музыка улана берет.'
          : 'Enter fullscreen on the video and leave the browser — swipe the PiP window to the screen edge to collapse it into a thin tab.';
    toast(msg, 'info');
  }, [fullScreenOpen, locale, openFullScreen, restoreFromPip, toast]);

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

    const syncNativePlaylist = (
      target: YTPlayerInstance,
      startSeconds = 0,
      autoPlay = true,
    ) => {
      const s = usePlayerStore.getState();
      if (!s.currentSong) return;

      const isRepeatOne = s.repeatMode === 'one';
      const ids = isRepeatOne
        ? [s.currentSong.videoId]
        : s.queue.length > 0
          ? s.queue.slice(0, 200).map((q) => q.videoId)
          : [s.currentSong.videoId];

      const startIdx = isRepeatOne
        ? 0
        : Math.max(0, ids.indexOf(s.currentSong.videoId));

      const sig = `${isRepeatOne ? 'one' : 'list'}:${ids.join(',')}`;
      loadedPlaylistSigRef.current = sig;
      loadedPlaylistCountRef.current = ids.length;
      loadedVideoIdRef.current = s.currentSong.videoId;
      transitioningUntilRef.current = Date.now() + 3500;

      try {
        if (autoPlay) {
          target.loadPlaylist(ids, startIdx, startSeconds);
        } else {
          target.cuePlaylist(ids, startIdx, startSeconds);
        }
        target.setLoop(s.repeatMode === 'all' || s.repeatMode === 'one');
        target.setShuffle(Boolean(s.shuffle && !s.smartShuffleActive && !isRepeatOne));
      } catch {
        // Fallback to single video API if playlist load fails
        if (autoPlay) {
          target.loadVideoById(s.currentSong.videoId, startSeconds);
        } else {
          target.cueVideoById(s.currentSong.videoId, startSeconds);
        }
      }
    };

    const reportTrackComplete = (song: typeof currentSong | null, durSec: number) => {
      if (!song) return;
      const dur = Math.round(durSec || song.durationSec || 0);
      const s = usePlayerStore.getState();
      apiFetch('/playback/event', {
        method: 'POST',
        body: JSON.stringify({
          videoId: song.videoId,
          eventType: 'COMPLETE',
          durationPlayed: dur,
          durationMs: dur * 1000,
          positionMs: dur * 1000,
          title: song.title,
          artist: song.artist,
          channelId: song.channelId,
          genre: song.genre || undefined,
          countryCode: song.countryCode || undefined,
          language: song.language || undefined,
          contextType: s.contextType,
          smartShuffleMode: s.smartShuffleActive ? s.smartShuffleMode : undefined,
        }),
      }).catch(() => {});
    };

    const player = new window.YT.Player(mountEl, {
      videoId: currentSong.videoId,
      width: '100%',
      height: '100%',
      playerVars: {
        autoplay: isPlaying ? 1 : 0,
        controls: 1, // Keep official YouTube player controls intact
        rel: 0,
        fs: 1,
        playsinline: 1,
        enablejsapi: 1,
        ...(typeof window !== 'undefined' ? { origin: window.location.origin } : {}),
      },
      events: {
        onReady: (event) => {
          setPlayerReady(true);
          const iframeEl = playerContainerRef.current?.querySelector('iframe');
          if (iframeEl) {
            iframeEl.setAttribute(
              'allow',
              'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen; web-share',
            );
            iframeEl.setAttribute('allowfullscreen', 'true');
          }
          const s = usePlayerStore.getState();
          event.target.setVolume(Math.round(s.volume * 100));
          if (s.muted) event.target.mute();

          const resumeSec =
            s.currentTime > 2 &&
            s.currentTime < (s.duration || s.currentSong?.durationSec || 99999) - 3
              ? Math.floor(s.currentTime)
              : 0;

          // Load full queue natively into YouTube IFrame so background tabs advance & loop without pausing!
          if (s.queue.length > 1 || s.repeatMode === 'all' || s.repeatMode === 'one') {
            syncNativePlaylist(event.target, resumeSec, s.isPlaying);
          } else {
            if (resumeSec > 0) {
              try {
                event.target.seekTo(resumeSec, true);
              } catch {
                // ignore
              }
            }
            if (s.isPlaying) {
              event.target.playVideo();
            }
          }
        },
        onStateChange: (event) => {
          const state = event.data;
          const s = usePlayerStore.getState();
          // YT.PlayerState: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
          if (state === 1) {
            lastPlayingAtRef.current = Date.now();
            consecutiveErrorsRef.current = 0;

            // Detect native YouTube playlist auto-advance (works seamlessly in background Chrome tabs!)
            const liveVideoId = event.target.getVideoData?.()?.video_id;
            const livePlaylistIdx = event.target.getPlaylistIndex?.();
            if (liveVideoId && liveVideoId !== loadedVideoIdRef.current) {
              if (s.currentSong && s.currentSong.videoId === loadedVideoIdRef.current) {
                reportTrackComplete(s.currentSong, s.duration || s.currentSong.durationSec || 0);
              }
              // If YouTube looped back to index 0 of its old playlist while new upcoming tracks were appended in store,
              // advance into the newly appended queue track instead of looping!
              if (
                livePlaylistIdx === 0 &&
                s.queueIndex === loadedPlaylistCountRef.current - 1 &&
                s.queue.length > loadedPlaylistCountRef.current
              ) {
                void s.nextTrack(false);
                return;
              }
              loadedVideoIdRef.current = liveVideoId;
              s.syncTrackFromPlayer(liveVideoId, livePlaylistIdx);
            }

            const fresh = usePlayerStore.getState();
            fresh.setBuffering(false);
            fresh.setError(null);
            if (!fresh.isPlaying) fresh.setPlaying(true);
            try {
              event.target.setLoop(fresh.repeatMode === 'all' || fresh.repeatMode === 'one');
            } catch {
              // ignore
            }
            const dur = event.target.getDuration?.() || fresh.currentSong?.durationSec || 0;
            const cur = event.target.getCurrentTime?.() || 0;
            fresh.setProgress(cur, dur);
          } else if (state === 2) {
            s.setBuffering(false);
            const inTransition = Date.now() < transitioningUntilRef.current;
            const isHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
            if (inTransition && s.isPlaying) {
              // Ignore transient PAUSED emitted during playlist track switch and resume
              try {
                event.target.playVideo();
              } catch {
                // ignore
              }
              return;
            }
            if (isHidden) {
              wasPlayingBeforeHideRef.current = true;
            }
            if (s.isPlaying) s.setPlaying(false);
          } else if (state === 3) {
            s.setBuffering(true);
            const liveVideoId = event.target.getVideoData?.()?.video_id;
            const livePlaylistIdx = event.target.getPlaylistIndex?.();
            if (liveVideoId && liveVideoId !== loadedVideoIdRef.current) {
              loadedVideoIdRef.current = liveVideoId;
              s.syncTrackFromPlayer(liveVideoId, livePlaylistIdx);
            }
          } else if (state === 5) {
            // CUED: in background Chrome tabs, YouTube sometimes cues instead of auto-playing
            if (s.isPlaying) {
              try {
                event.target.playVideo();
              } catch {
                // ignore
              }
            } else {
              s.setBuffering(false);
            }
          } else if (state === -1) {
            if (!s.isPlaying) s.setBuffering(false);
          } else if (state === 0) {
            s.setBuffering(false);
            // Video ended naturally
            const prevSong = s.currentSong;
            reportTrackComplete(prevSong, event.target.getDuration?.() || prevSong?.durationSec || 0);

            if (s.repeatMode === 'one' && prevSong) {
              transitioningUntilRef.current = Date.now() + 2500;
              try {
                event.target.seekTo(0, true);
                event.target.playVideo();
              } catch {
                // ignore
              }
              return;
            }

            if (s.queue.length <= 1) {
              if (s.autoplaySimilar && s.repeatMode !== 'one') {
                void s.nextTrack(false);
              } else if (s.repeatMode === 'all' && prevSong) {
                transitioningUntilRef.current = Date.now() + 2500;
                try {
                  event.target.seekTo(0, true);
                  event.target.playVideo();
                } catch {
                  // ignore
                }
              } else {
                void s.nextTrack(false);
              }
              return;
            }

            // If queue grew after this track started (YouTube only had 1 track loaded), advance immediately
            if (loadedPlaylistCountRef.current <= 1) {
              void s.nextTrack(false);
              return;
            }

            // Multi-track native YouTube playlist automatically advances & loops inside the iframe.
            // Keep a short safety fallback in case YouTube stays on ENDED/CUED.
            transitioningUntilRef.current = Date.now() + 4000;
            const endedVideoId = prevSong?.videoId;
            window.setTimeout(() => {
              const p = playerRef.current;
              const curState = usePlayerStore.getState();
              if (!p || !curState.isPlaying) return;
              try {
                const ytState = p.getPlayerState?.();
                const ytVid = p.getVideoData?.()?.video_id;
                if (ytState === 0 || (ytState === 5 && ytVid === endedVideoId)) {
                  if (
                    curState.repeatMode === 'all' &&
                    curState.queue.length <= loadedPlaylistCountRef.current &&
                    !curState.autoplaySimilar
                  ) {
                    p.setLoop(true);
                    p.nextVideo();
                    p.playVideo();
                  } else {
                    void curState.nextTrack(false);
                  }
                } else if (ytState === 5 || ytState === -1) {
                  p.playVideo();
                }
              } catch {
                // ignore
              }
            }, 900);
          }
        },
        onError: (event) => {
          const s = usePlayerStore.getState();
          const code = event.data;
          let msg = 'This YouTube video cannot be played right now.';
          if (code === 101 || code === 150) {
            msg = 'The video owner restricted embedded playback. Skipping to next track...';
          } else if (code === 100) {
            msg = 'This video is no longer available on YouTube. Skipping to next track...';
          }
          consecutiveErrorsRef.current += 1;
          s.setError(msg);
          if (s.queue.length > 1 && consecutiveErrorsRef.current <= 5) {
            transitioningUntilRef.current = Date.now() + 3000;
            window.setTimeout(() => {
              try {
                playerRef.current?.nextVideo();
              } catch {
                usePlayerStore.getState().nextTrack(false);
              }
            }, 600);
          } else {
            s.setPlaying(false);
          }
        },
      },
    });

    playerRef.current = player;
  }, [apiReady, Boolean(currentSong)]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      try {
        if (pipWindowRef.current && !pipWindowRef.current.closed) {
          pipWindowRef.current.close();
        }
        playerRef.current?.destroy();
      } catch {
        // ignore
      }
      pipWindowRef.current = null;
      playerRef.current = null;
      loadedVideoIdRef.current = null;
      loadedPlaylistSigRef.current = '';
      loadedPlaylistCountRef.current = 0;
    };
  }, []);

  // Sync queue / currentSong / repeatMode changes into YouTube's native playlist
  useEffect(() => {
    if (!playerReady || !playerRef.current || !currentSong) return;
    const p = playerRef.current;

    const isRepeatOne = repeatMode === 'one';
    const ids = isRepeatOne
      ? [currentSong.videoId]
      : queue.length > 0
        ? queue.slice(0, 200).map((q) => q.videoId)
        : [currentSong.videoId];
    const desiredSig = `${isRepeatOne ? 'one' : 'list'}:${ids.join(',')}`;

    try {
      // 1. If the user switched to a different track
      if (loadedVideoIdRef.current !== currentSong.videoId) {
        loadedVideoIdRef.current = currentSong.videoId;
        transitioningUntilRef.current = Date.now() + 3500;

        if (desiredSig === loadedPlaylistSigRef.current && ids.length > 1) {
          // Same queue: jump cleanly inside YouTube's loaded playlist
          const ytList = p.getPlaylist?.();
          const ytIdx = Array.isArray(ytList) ? ytList.indexOf(currentSong.videoId) : -1;
          const targetIdx = ytIdx >= 0 ? ytIdx : Math.max(0, ids.indexOf(currentSong.videoId));
          p.playVideoAt(targetIdx);
          if (!isPlaying) p.pauseVideo();
          return;
        }

        // Different queue (or repeatMode === 'one'): load native playlist so background auto-loop works
        const startIdx = isRepeatOne ? 0 : Math.max(0, ids.indexOf(currentSong.videoId));
        loadedPlaylistSigRef.current = desiredSig;
        loadedPlaylistCountRef.current = ids.length;
        if (isPlaying) {
          p.loadPlaylist(ids, startIdx, 0);
        } else {
          p.cuePlaylist(ids, startIdx, 0);
        }
        p.setLoop(repeatMode === 'all' || repeatMode === 'one');
        p.setShuffle(Boolean(shuffle && !smartShuffleActive && !isRepeatOne));
        return;
      }

      // 2. Same track is playing: only reload YouTube playlist if repeatMode toggled to/from 'one'.
      // Never reload mid-song just because upcoming similar/shuffle tracks were appended!
      const loadedWasOne = loadedPlaylistSigRef.current.startsWith('one:');
      if (desiredSig !== loadedPlaylistSigRef.current && loadedWasOne !== isRepeatOne) {
        const curTime = Math.floor(p.getCurrentTime?.() || 0);
        const startIdx = isRepeatOne ? 0 : Math.max(0, ids.indexOf(currentSong.videoId));
        loadedPlaylistSigRef.current = desiredSig;
        loadedPlaylistCountRef.current = ids.length;
        transitioningUntilRef.current = Date.now() + 3500;
        if (isPlaying) {
          p.loadPlaylist(ids, startIdx, curTime);
        } else {
          p.cuePlaylist(ids, startIdx, curTime);
        }
        p.setLoop(repeatMode === 'all' || repeatMode === 'one');
        p.setShuffle(Boolean(shuffle && !smartShuffleActive && !isRepeatOne));
      }
    } catch {
      // ignore transient player errors
    }
  }, [currentSong?.videoId, queue, queueIndex, repeatMode, playerReady]);

  // Keep YouTube native loop & shuffle flags synced without interrupting current song
  useEffect(() => {
    if (!playerReady || !playerRef.current) return;
    try {
      playerRef.current.setLoop(repeatMode === 'all' || repeatMode === 'one');
      playerRef.current.setShuffle(Boolean(shuffle && !smartShuffleActive && repeatMode !== 'one'));
    } catch {
      // ignore
    }
  }, [repeatMode, shuffle, smartShuffleActive, playerReady]);

  // Play / Pause sync
  useEffect(() => {
    if (!playerReady || !playerRef.current || !currentSong) return;
    try {
      const ytState = playerRef.current.getPlayerState?.();
      if (isPlaying) {
        if (ytState === 1) {
          setBuffering(false);
        } else if (ytState !== 3) {
          playerRef.current.playVideo();
        }
      } else {
        setBuffering(false);
        if (ytState === 1) {
          playerRef.current.pauseVideo();
        }
      }
    } catch {
      // ignore
    }
  }, [isPlaying, playerReady, currentSong?.videoId, setBuffering]);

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

  // Poll current playback time & reconcile real YT player state (prevents stuck buffering spinner)
  useEffect(() => {
    if (!playerReady || !currentSong) return;
    const interval = setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      try {
        const state = p.getPlayerState?.();
        const store = usePlayerStore.getState();
        if (state === 1) {
          if (store.isBuffering) store.setBuffering(false);
          if (!store.isPlaying) store.setPlaying(true);
          const cur = p.getCurrentTime?.() || 0;
          const dur = p.getDuration?.() || currentSong.durationSec || 0;
          store.setProgress(cur, dur);
        } else if (state === 2) {
          if (store.isBuffering) store.setBuffering(false);
          if (store.isPlaying && Date.now() >= transitioningUntilRef.current) {
            store.setPlaying(false);
          }
          const cur = p.getCurrentTime?.() || 0;
          const dur = p.getDuration?.() || currentSong.durationSec || 0;
          store.setProgress(cur, dur);
        } else if (state === 5 || state === -1 || state === 0) {
          if (store.isBuffering && !store.isPlaying) {
            store.setBuffering(false);
          }
        }
      } catch {
        // ignore
      }
    }, 220);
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
        const recentlyPlaying = Date.now() - lastPlayingAtRef.current < 1800;
        wasPlayingBeforeHideRef.current = s.isPlaying || recentlyPlaying;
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
          wasPlayingBeforeHideRef.current = false;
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

  // Track exact bounding rect of FullScreenPlayer's video slot (including live scroll tracking)
  // so the live YouTube iframe docks smoothly into the theater stage without ever remounting!
  useEffect(() => {
    if (!fullScreenOpen || typeof window === 'undefined') {
      setFsSlotRect(null);
      setFsScrolling(false);
      return;
    }

    const findVisibleSlot = (): HTMLElement | null => {
      const slot = document.getElementById('tunify-fullscreen-video-slot');
      if (slot) {
        const r = slot.getBoundingClientRect();
        if (r.width > 40 && r.height > 40) return slot;
      }
      return null;
    };

    let ro: ResizeObserver | null = null;
    let observedEl: HTMLElement | null = null;
    let scrollEl: HTMLElement | null = null;
    let scrollStopTimer: number | null = null;

    function onScroll() {
      setFsScrolling(true);
      measure();
      if (scrollStopTimer !== null) window.clearTimeout(scrollStopTimer);
      scrollStopTimer = window.setTimeout(() => setFsScrolling(false), 120);
    }

    function measure() {
      const el = findVisibleSlot();
      if (ro && el !== observedEl) {
        if (observedEl) ro.unobserve(observedEl);
        if (el) ro.observe(el);
        observedEl = el;
      }
      const nextScrollEl = document.getElementById('tunify-fullscreen-scroll');
      if (nextScrollEl !== scrollEl) {
        if (scrollEl) scrollEl.removeEventListener('scroll', onScroll);
        scrollEl = nextScrollEl;
        if (scrollEl) scrollEl.addEventListener('scroll', onScroll, { passive: true });
      }
      if (!el) {
        setFsSlotRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      const scrollTopBound = scrollEl ? scrollEl.getBoundingClientRect().top : 0;
      const clipTop = Math.max(0, Math.round(scrollTopBound - r.top));
      setFsSlotRect((prev) => {
        const top = Math.round(r.top);
        const left = Math.round(r.left);
        const width = Math.round(r.width);
        if (
          prev &&
          prev.top === top &&
          prev.left === left &&
          prev.width === width &&
          prev.clipTop === clipTop
        ) {
          return prev;
        }
        return { top, left, width, clipTop };
      });
    }

    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
    }

    measure();
    const raf = requestAnimationFrame(measure);
    const t1 = window.setTimeout(measure, 100);
    const t2 = window.setTimeout(measure, 280);

    window.addEventListener('resize', measure);
    window.addEventListener('tunify-fs-layout-change', measure);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      if (scrollStopTimer !== null) window.clearTimeout(scrollStopTimer);
      ro?.disconnect();
      if (scrollEl) scrollEl.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      window.removeEventListener('tunify-fs-layout-change', measure);
    };
  }, [fullScreenOpen, currentSong?.videoId]);

  if (!currentSong) return null;

  // Position smoothly: dedicated right sidebar block on desktop (lg+) so it NEVER overlaps tracks,
  // compact small dock on mobile (< lg), or pixel-aligned FullScreen theater slot.
  // IMPORTANT: Always keep the official YouTube video genuinely visible and unobstructed
  // (never hidden, never display:none, never opacity:0!).
  const isSlotDocked = Boolean(fullScreenOpen && fsSlotRect);
  const isTheaterMode = fullScreenOpen && !isSlotDocked;
  const isDedicatedRightPanel = !fullScreenOpen && !queueOpen;

  const containerPositionClass = isSlotDocked
    ? 'fixed z-[55] rounded-2xl bg-[#120A1E] border border-white/10 shadow-[0_24px_80px_-14px_rgba(168,85,247,0.55)] overflow-hidden'
    : isTheaterMode
      ? 'fixed z-[55] left-1/2 -translate-x-1/2 top-[68px] sm:top-[76px] w-[min(94vw,760px)] rounded-2xl bg-[#140D20] border border-white/10 shadow-[0_24px_80px_-14px_rgba(168,85,247,0.5)] overflow-hidden'
      : isDedicatedRightPanel
        ? 'fixed z-40 bottom-[calc(122px+env(safe-area-inset-bottom))] md:bottom-[92px] right-2 md:right-4 w-[144px] min-[360px]:w-[172px] sm:w-[196px] rounded-xl bg-[#140D20] shadow-[0_10px_32px_rgba(9,7,16,0.85)] overflow-hidden lg:z-30 lg:top-0 lg:bottom-20 lg:right-0 lg:w-[248px] lg:rounded-none lg:bg-[#0F0A18]/90 lg:backdrop-blur-2xl lg:shadow-none lg:p-3.5 lg:flex lg:flex-col'
        : 'fixed z-[45] bottom-[calc(122px+env(safe-area-inset-bottom))] md:bottom-[92px] right-2 lg:right-4 w-[144px] min-[360px]:w-[172px] sm:w-[196px] lg:w-[216px] rounded-xl bg-[#140D20] shadow-[0_10px_32px_rgba(9,7,16,0.9)] overflow-hidden';

  const slotInlineStyle: React.CSSProperties | undefined = isSlotDocked && fsSlotRect
    ? {
        top: `${fsSlotRect.top}px`,
        left: `${fsSlotRect.left}px`,
        width: `${fsSlotRect.width}px`,
        clipPath: fsSlotRect.clipTop > 0 ? `inset(${fsSlotRect.clipTop}px 0px 0px 0px)` : undefined,
      }
    : undefined;

  return (
    <div
      style={slotInlineStyle}
      className={`${containerPositionClass} ${
        fsScrolling
          ? 'transition-none'
          : 'transition-[top,left,width,border-radius,box-shadow] duration-300 ease-out'
      }`}
    >
      {/* Compact Outer Header — Never overlays the YouTube video viewport */}
      <div
        className={`flex items-center justify-between gap-1.5 text-[10px] ${
          isDedicatedRightPanel
            ? 'px-2 py-1 bg-[#100A19] lg:px-0.5 lg:pt-2 lg:pb-2.5 lg:bg-transparent'
            : 'px-2 py-1 bg-[#100A19]'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0 leading-none">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#A855F7] shrink-0" />
          <span className="font-medium text-[#F7F4FF] truncate lg:text-[11px]">
            {inPip ? 'PiP Active' : isDedicatedRightPanel ? 'Player' : 'YouTube'}
          </span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleTogglePiP()}
            title="Picture-in-Picture"
            className={`p-1 rounded inline-flex items-center justify-center transition ${
              inPip
                ? 'text-[#D8B4FE] bg-[#7C3AED]/25'
                : 'text-[#A196B5] hover:text-[#D8B4FE] hover:bg-white/[0.06]'
            }`}
          >
            <PictureInPicture2 className="w-3 h-3 shrink-0" />
          </button>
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
            onClick={() => (fullScreenOpen ? closeFullScreen() : openFullScreen())}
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

      {/* Unobstructed Official 16:9 YouTube IFrame Viewport (moves seamlessly into Document PiP) */}
      <div
        className={`relative w-full aspect-video bg-black shrink-0 ${
          isDedicatedRightPanel ? 'lg:rounded-xl lg:overflow-hidden lg:shadow-[0_8px_28px_rgba(9,7,16,0.75)]' : ''
        }`}
      >
        <div ref={playerDockSlotRef} className="w-full h-full">
          <div ref={playerViewportRef} className="w-full h-full">
            <div ref={playerContainerRef} className="w-full h-full" />
          </div>
        </div>
        {inPip && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-[#100A19]/95 text-[#A196B5] text-[10px] px-3 text-center">
            <PictureInPicture2 className="w-4 h-4 text-[#A855F7]" />
            <span>Playing in Picture-in-Picture</span>
            <button
              type="button"
              onClick={() => void handleTogglePiP()}
              className="px-2.5 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-[#F7F4FF] text-[10px] font-medium transition"
            >
              Return here
            </button>
          </div>
        )}
      </div>

      {/* Dedicated Desktop Right-Sidebar Now Playing Info (below the compact video) */}
      {isDedicatedRightPanel && (
        <div className="hidden lg:flex flex-col gap-3 mt-3.5 min-w-0">
          <div className="min-w-0 px-0.5">
            <p className="text-xs font-semibold text-[#F7F4FF] leading-snug line-clamp-2">
              {currentSong.title}
            </p>
            <p className="text-[11px] text-[#A196B5] truncate mt-1">
              {currentSong.artist}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleTogglePiP()}
              className="flex-1 px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[11px] font-medium text-[#D8B4FE] inline-flex items-center justify-center gap-1.5 leading-none transition"
            >
              <PictureInPicture2 className="w-3.5 h-3.5 shrink-0" />
              <span>Mini PiP</span>
            </button>
            <button
              type="button"
              onClick={() => openFullScreen()}
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[11px] font-medium text-[#A196B5] hover:text-[#F7F4FF] inline-flex items-center justify-center gap-1.5 leading-none transition"
            >
              <Maximize2 className="w-3.5 h-3.5 shrink-0" />
              <span>Theater</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
