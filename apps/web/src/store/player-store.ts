import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SmartShuffleMode, YouTubeSong } from '@/types';
import { apiFetch } from '@/lib/api';

export type RepeatMode = 'off' | 'all' | 'one';

interface PlayerState {
  currentSong: YouTubeSong | null;
  queue: YouTubeSong[];
  queueIndex: number;
  recentSongs: YouTubeSong[];
  isPlaying: boolean;
  isBuffering: boolean;
  error: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  smartShuffleActive: boolean;
  smartShuffleMode: SmartShuffleMode;
  smartShuffleGenre: string | null;
  smartShuffleLoading: boolean;
  autoplaySimilar: boolean;
  similarLoading: boolean;
  queueOpen: boolean;
  fullScreenOpen: boolean;
  seekRequest: number | null;
  contextType: string;
  contextId: string | null;

  playSong: (
    song: YouTubeSong,
    queue?: YouTubeSong[],
    context?: { type?: string; id?: string; smartShuffleMode?: SmartShuffleMode; genre?: string },
  ) => void;
  startSmartShuffle: (mode?: SmartShuffleMode, genre?: string) => Promise<{ ok: boolean; warning?: string }>;
  extendSmartShuffleQueue: () => Promise<void>;
  extendSimilarQueue: (seedSong?: YouTubeSong) => Promise<YouTubeSong[]>;
  toggleAutoplaySimilar: () => void;
  togglePlay: () => void;
  setPlaying: (val: boolean) => void;
  setBuffering: (val: boolean) => void;
  setError: (err: string | null) => void;
  setProgress: (currentTime: number, duration?: number) => void;
  requestSeek: (seconds: number) => void;
  clearSeekRequest: () => void;
  nextTrack: (manualSkip?: boolean) => Promise<void>;
  prevTrack: () => void;
  syncTrackFromPlayer: (videoId: string, playlistIndex?: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addToQueue: (song: YouTubeSong) => void;
  playNext: (song: YouTubeSong) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (from: number, to: number) => void;
  clearUpcomingQueue: () => void;
  toggleQueueOpen: (open?: boolean) => void;
  openFullScreen: () => void;
  closeFullScreen: () => void;
  dismissCurrentRecommendation: () => void;
}

function reportPlaybackInteraction(
  song: YouTubeSong,
  eventType: 'PLAY' | 'COMPLETE' | 'SKIP' | 'REPLAY' | 'DISLIKE',
  extra?: {
    positionMs?: number;
    durationPlayed?: number;
    contextType?: string;
    contextId?: string | null;
    smartShuffleMode?: string | null;
  },
) {
  apiFetch('/playback/event', {
    method: 'POST',
    body: JSON.stringify({
      videoId: song.videoId,
      eventType,
      positionMs: extra?.positionMs ?? 0,
      durationMs: (song.durationSec || 0) * 1000,
      durationPlayed: extra?.durationPlayed ?? 0,
      title: song.title,
      artist: song.artist,
      channelId: song.channelId,
      channelTitle: song.channelTitle,
      thumbnailUrl: song.thumbnailUrl,
      durationSec: song.durationSec,
      genre: song.genre || undefined,
      countryCode: song.countryCode || undefined,
      language: song.language || undefined,
      category: song.category || undefined,
      contentType: song.contentType,
      contextType: extra?.contextType || 'player',
      contextId: extra?.contextId || undefined,
      smartShuffleMode: extra?.smartShuffleMode || undefined,
    }),
  }).catch(() => {});
}

export const usePlayerStore = create<PlayerState>()(
  persist(
    (set, get) => ({
      currentSong: null,
      queue: [],
      queueIndex: -1,
      recentSongs: [],
      isPlaying: false,
      isBuffering: false,
      error: null,
      currentTime: 0,
      duration: 0,
      volume: 0.8,
      muted: false,
      shuffle: false,
      repeatMode: 'all',
      smartShuffleActive: false,
      smartShuffleMode: 'my_taste',
      smartShuffleGenre: null,
      smartShuffleLoading: false,
      autoplaySimilar: true,
      similarLoading: false,
      queueOpen: false,
      fullScreenOpen: false,
      seekRequest: null,
      contextType: 'discovery',
      contextId: null,

      playSong: (song, providedQueue, context) => {
        const state = get();
        const isReplay = state.recentSongs.some((s) => s.videoId === song.videoId);
        const queue = providedQueue && providedQueue.length > 0 ? providedQueue : [song];
        const idx = queue.findIndex((s) => s.videoId === song.videoId);
        const queueIndex = idx >= 0 ? idx : 0;
        const normalizedQueue = idx >= 0 ? queue : [song, ...queue];

        const recent = [
          song,
          ...state.recentSongs.filter((s) => s.videoId !== song.videoId),
        ].slice(0, 30);

        const isSmart = Boolean(context?.smartShuffleMode);
        const isSameSong = state.currentSong?.videoId === song.videoId;

        set({
          currentSong: song,
          queue: normalizedQueue,
          queueIndex,
          recentSongs: recent,
          isPlaying: true,
          isBuffering: !isSameSong,
          error: null,
          currentTime: isSameSong ? state.currentTime : 0,
          duration: song.durationSec || (isSameSong ? state.duration : 0),
          contextType: context?.type || (isSmart ? 'smart_shuffle' : 'discovery'),
          contextId: context?.id || null,
          smartShuffleActive: isSmart ? true : context?.type === 'smart_shuffle',
          smartShuffleMode: context?.smartShuffleMode || state.smartShuffleMode,
          smartShuffleGenre: context?.genre ?? (isSmart ? null : state.smartShuffleGenre),
        });

        reportPlaybackInteraction(song, isReplay ? 'REPLAY' : 'PLAY', {
          contextType: context?.type || 'discovery',
          contextId: context?.id,
          smartShuffleMode: context?.smartShuffleMode,
        });

        // Always keep an active queue of similar tracks when playing 1 song or near end of list
        if (
          !isSmart &&
          state.autoplaySimilar &&
          state.repeatMode !== 'one' &&
          normalizedQueue.length - 1 - queueIndex < 3
        ) {
          void get().extendSimilarQueue(song);
        }
      },

      startSmartShuffle: async (mode = 'my_taste', genre) => {
        set({ smartShuffleLoading: true, smartShuffleMode: mode, smartShuffleGenre: genre || null });
        try {
          const qs = new URLSearchParams({ mode, limit: '20' });
          if (genre) qs.set('genre', genre);
          const data = await apiFetch<{
            items: YouTubeSong[];
            warning?: string;
            apiConfigured: boolean;
          }>(`/smart-shuffle/generate?${qs.toString()}`);

          if (data.items && data.items.length > 0) {
            get().playSong(data.items[0], data.items, {
              type: 'smart_shuffle',
              smartShuffleMode: mode,
              genre,
            });
            set({ smartShuffleLoading: false, smartShuffleActive: true, shuffle: true });
            return { ok: true, warning: data.warning };
          }
          set({ smartShuffleLoading: false });
          return {
            ok: false,
            warning:
              data.warning || 'No tracks returned for Smart Shuffle. Check YouTube API configuration.',
          };
        } catch {
          set({ smartShuffleLoading: false });
          return { ok: false, warning: 'Failed to generate Smart Shuffle queue.' };
        }
      },

      extendSmartShuffleQueue: async () => {
        const state = get();
        if (!state.smartShuffleActive || state.smartShuffleLoading) return;
        set({ smartShuffleLoading: true });
        try {
          const excludeVideoIds = state.queue.map((s) => s.videoId).slice(-40);
          const data = await apiFetch<{ items: YouTubeSong[] }>('/smart-shuffle/next', {
            method: 'POST',
            body: JSON.stringify({
              mode: state.smartShuffleMode,
              genre: state.smartShuffleGenre || undefined,
              excludeVideoIds,
            }),
          });
          if (data.items?.length) {
            const existing = new Set(get().queue.map((s) => s.videoId));
            const additions = data.items.filter((i) => !existing.has(i.videoId));
            if (additions.length > 0) {
              set((s) => ({ queue: [...s.queue, ...additions] }));
            }
          }
        } catch {
          // ignore silent background refill errors
        } finally {
          set({ smartShuffleLoading: false });
        }
      },

      extendSimilarQueue: async (seedSong) => {
        const state = get();
        const seed = seedSong || state.currentSong;
        if (!seed || state.similarLoading) return [];
        set({ similarLoading: true });
        try {
          const excludeVideoIds = Array.from(
            new Set([
              seed.videoId,
              ...state.queue.map((s) => s.videoId),
            ]),
          ).slice(-50);

          const data = await apiFetch<{ items: YouTubeSong[] }>('/smart-shuffle/similar', {
            method: 'POST',
            body: JSON.stringify({
              videoId: seed.videoId,
              title: seed.title,
              artist: seed.artist,
              channelId: seed.channelId || undefined,
              genre: seed.genre || undefined,
              countryCode: seed.countryCode || undefined,
              language: seed.language || undefined,
              category: seed.category || undefined,
              excludeVideoIds,
            }),
          });

          if (data.items?.length) {
            const existing = new Set(get().queue.map((s) => s.videoId));
            const additions = data.items.filter((i) => i.videoId && !existing.has(i.videoId));
            if (additions.length > 0) {
              set((s) => ({ queue: [...s.queue, ...additions] }));
              return additions;
            }
          }
          return [];
        } catch {
          return [];
        } finally {
          set({ similarLoading: false });
        }
      },

      toggleAutoplaySimilar: () =>
        set((s) => ({ autoplaySimilar: !s.autoplaySimilar })),

      togglePlay: () => {
        const { currentSong, isPlaying } = get();
        if (!currentSong) return;
        set({ isPlaying: !isPlaying, isBuffering: false, error: null });
      },

      setPlaying: (isPlaying) =>
        set((state) => ({
          isPlaying,
          isBuffering: isPlaying ? state.isBuffering : false,
        })),
      setBuffering: (isBuffering) => set({ isBuffering }),
      setError: (error) => set({ error, isBuffering: false }),

      setProgress: (currentTime, duration) =>
        set((state) => ({
          currentTime,
          duration:
            duration && Number.isFinite(duration) && duration > 0
              ? duration
              : state.duration,
        })),

      requestSeek: (seconds) =>
        set({ seekRequest: Math.max(0, seconds), currentTime: Math.max(0, seconds) }),
      clearSeekRequest: () => set({ seekRequest: null }),

      nextTrack: async (manualSkip = false) => {
        const state = get();
        const {
          queue,
          queueIndex,
          shuffle,
          repeatMode,
          currentSong,
          currentTime,
          duration,
          recentSongs,
          smartShuffleActive,
          smartShuffleMode,
          autoplaySimilar,
        } = state;
        if (queue.length === 0) return;

        // Report skip signal when manually skipped early (< 80% complete)
        if (manualSkip && currentSong && (duration === 0 || currentTime < duration * 0.8)) {
          reportPlaybackInteraction(currentSong, 'SKIP', {
            positionMs: Math.round(currentTime * 1000),
            durationPlayed: Math.round(currentTime),
            contextType: state.contextType,
            smartShuffleMode: smartShuffleActive ? smartShuffleMode : null,
          });
        }

        if (repeatMode === 'one' && currentSong && !manualSkip) {
          set({ seekRequest: 0, currentTime: 0, isPlaying: true });
          return;
        }

        let nextIdx: number;
        if (shuffle && !smartShuffleActive && queue.length > 1) {
          do {
            nextIdx = Math.floor(Math.random() * queue.length);
          } while (nextIdx === queueIndex);
        } else {
          nextIdx = queueIndex + 1;
        }

        let workingQueue = queue;
        if (nextIdx >= workingQueue.length) {
          if (autoplaySimilar && !smartShuffleActive && (repeatMode === 'off' || workingQueue.length <= 3)) {
            const additions = await get().extendSimilarQueue(currentSong || workingQueue[workingQueue.length - 1]);
            workingQueue = get().queue;
            if (additions.length > 0 && nextIdx < workingQueue.length) {
              // continue smoothly into newly fetched similar songs
            } else if (repeatMode === 'all') {
              nextIdx = 0;
            } else {
              set({ isPlaying: false });
              return;
            }
          } else if (repeatMode === 'all') {
            nextIdx = 0;
          } else {
            set({ isPlaying: false });
            return;
          }
        }

        const next = workingQueue[nextIdx];
        if (!next) return;

        set({
          currentSong: next,
          queueIndex: nextIdx,
          recentSongs: [next, ...recentSongs.filter((s) => s.videoId !== next.videoId)].slice(0, 30),
          isPlaying: true,
          isBuffering: true,
          error: null,
          currentTime: 0,
          duration: next.durationSec || 0,
        });

        reportPlaybackInteraction(next, 'PLAY', {
          contextType: state.contextType,
          smartShuffleMode: smartShuffleActive ? smartShuffleMode : null,
        });

        // Auto-extend Smart Shuffle or Similar Songs queue when approaching the end
        if (smartShuffleActive && workingQueue.length - nextIdx <= 3) {
          void get().extendSmartShuffleQueue();
        } else if (
          !smartShuffleActive &&
          autoplaySimilar &&
          repeatMode !== 'one' &&
          workingQueue.length - nextIdx <= 3
        ) {
          void get().extendSimilarQueue(next);
        }
      },

      prevTrack: () => {
        const { currentTime, queue, queueIndex, repeatMode, recentSongs } = get();
        if (currentTime > 3) {
          set({ seekRequest: 0, currentTime: 0 });
          return;
        }
        if (queue.length === 0) return;
        let prevIdx = queueIndex - 1;
        if (prevIdx < 0) {
          prevIdx = repeatMode === 'all' ? queue.length - 1 : 0;
        }
        const prev = queue[prevIdx];
        if (!prev) return;
        set({
          currentSong: prev,
          queueIndex: prevIdx,
          recentSongs: [prev, ...recentSongs.filter((s) => s.videoId !== prev.videoId)].slice(0, 30),
          isPlaying: true,
          isBuffering: true,
          error: null,
          currentTime: 0,
          duration: prev.durationSec || 0,
        });
      },

      syncTrackFromPlayer: (videoId, playlistIndex) => {
        const state = get();
        if (!videoId || state.currentSong?.videoId === videoId) return;
        const { queue, recentSongs, smartShuffleActive, smartShuffleMode } = state;

        let matchedIdx = -1;
        if (
          typeof playlistIndex === 'number' &&
          playlistIndex >= 0 &&
          playlistIndex < queue.length &&
          queue[playlistIndex]?.videoId === videoId
        ) {
          matchedIdx = playlistIndex;
        } else {
          matchedIdx = queue.findIndex((s) => s.videoId === videoId);
        }

        if (matchedIdx < 0) return;
        const next = queue[matchedIdx];
        if (!next) return;

        set({
          currentSong: next,
          queueIndex: matchedIdx,
          recentSongs: [next, ...recentSongs.filter((s) => s.videoId !== next.videoId)].slice(0, 30),
          isPlaying: true,
          isBuffering: false,
          error: null,
          currentTime: 0,
          duration: next.durationSec || 0,
        });

        reportPlaybackInteraction(next, 'PLAY', {
          contextType: state.contextType,
          smartShuffleMode: smartShuffleActive ? smartShuffleMode : null,
        });

        if (smartShuffleActive && queue.length - matchedIdx <= 3) {
          void get().extendSmartShuffleQueue();
        } else if (
          !smartShuffleActive &&
          state.autoplaySimilar &&
          state.repeatMode !== 'one' &&
          queue.length - matchedIdx <= 3
        ) {
          void get().extendSimilarQueue(next);
        }
      },

      setVolume: (volume) =>
        set({ volume: Math.min(1, Math.max(0, volume)), muted: volume === 0 }),

      toggleMute: () => set((s) => ({ muted: !s.muted })),
      toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),

      cycleRepeat: () =>
        set((s) => ({
          repeatMode:
            s.repeatMode === 'off' ? 'all' : s.repeatMode === 'all' ? 'one' : 'off',
        })),

      addToQueue: (song) => {
        const hadSong = Boolean(get().currentSong);
        set((s) => {
          if (!s.currentSong) {
            return {
              currentSong: song,
              queue: [song],
              queueIndex: 0,
              isPlaying: true,
              duration: song.durationSec || 0,
            };
          }
          if (s.queue.some((q) => q.videoId === song.videoId)) return s;
          return { queue: [...s.queue, song] };
        });
        if (!hadSong && get().autoplaySimilar && get().repeatMode !== 'one') {
          void get().extendSimilarQueue(song);
        }
      },

      playNext: (song) =>
        set((s) => {
          if (!s.currentSong) {
            return {
              currentSong: song,
              queue: [song],
              queueIndex: 0,
              isPlaying: true,
              duration: song.durationSec || 0,
            };
          }
          const nextQueue = s.queue.filter((q) => q.videoId !== song.videoId);
          const curIdx = nextQueue.findIndex((q) => q.videoId === s.currentSong?.videoId);
          nextQueue.splice(curIdx + 1, 0, song);
          return { queue: nextQueue, queueIndex: curIdx };
        }),

      removeFromQueue: (index) =>
        set((s) => {
          if (index === s.queueIndex) return s;
          const nextQueue = s.queue.filter((_, i) => i !== index);
          const nextIndex = index < s.queueIndex ? s.queueIndex - 1 : s.queueIndex;
          return { queue: nextQueue, queueIndex: nextIndex };
        }),

      moveQueueItem: (from, to) =>
        set((s) => {
          if (to < 0 || to >= s.queue.length || from === to) return s;
          const nextQueue = [...s.queue];
          const [moved] = nextQueue.splice(from, 1);
          nextQueue.splice(to, 0, moved);
          let nextIdx = s.queueIndex;
          if (s.queueIndex === from) nextIdx = to;
          else if (from < s.queueIndex && to >= s.queueIndex) nextIdx--;
          else if (from > s.queueIndex && to <= s.queueIndex) nextIdx++;
          return { queue: nextQueue, queueIndex: nextIdx };
        }),

      clearUpcomingQueue: () =>
        set((s) => {
          if (!s.currentSong) return { queue: [], queueIndex: -1 };
          return { queue: [s.currentSong], queueIndex: 0, smartShuffleActive: false };
        }),

      toggleQueueOpen: (open) =>
        set((s) => ({
          queueOpen: open !== undefined ? open : !s.queueOpen,
        })),

      openFullScreen: () => set({ fullScreenOpen: true }),

      closeFullScreen: () => set({ fullScreenOpen: false }),

      dismissCurrentRecommendation: () => {
        const { currentSong, smartShuffleMode } = get();
        if (!currentSong) return;
        reportPlaybackInteraction(currentSong, 'DISLIKE', { smartShuffleMode });
        apiFetch('/smart-shuffle/feedback', {
          method: 'POST',
          body: JSON.stringify({
            videoId: currentSong.videoId,
            mode: smartShuffleMode,
            action: 'DISMISSED',
          }),
        }).catch(() => {});
        get().nextTrack(true);
      },
    }),
    {
      name: 'tunify-player-v5',
      version: 3,
      migrate: (persistedState: unknown, version: number) => {
        const state = (persistedState || {}) as Partial<PlayerState>;
        if (version < 2) {
          return {
            ...state,
            repeatMode: state.repeatMode === 'one' ? 'one' : 'all',
            autoplaySimilar: true,
          };
        }
        if (version < 3) {
          return {
            ...state,
            autoplaySimilar: state.autoplaySimilar ?? true,
          };
        }
        return state;
      },
      partialize: (state) => ({
        currentSong: state.currentSong,
        queue: state.queue.slice(0, 100),
        queueIndex: state.queueIndex,
        currentTime: state.currentTime,
        duration: state.duration,
        recentSongs: state.recentSongs.slice(0, 20),
        volume: state.volume,
        muted: state.muted,
        shuffle: state.shuffle,
        repeatMode: state.repeatMode,
        smartShuffleMode: state.smartShuffleMode,
        autoplaySimilar: state.autoplaySimilar,
      }),
    },
  ),
);
