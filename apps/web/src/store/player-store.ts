import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Track } from '@/types';

export type RepeatMode = 'off' | 'all' | 'one';
export type FullScreenTab = 'artwork' | 'lyrics' | 'video';

interface PlayerState {
  currentTrack: Track | null;
  queue: Track[];
  queueIndex: number;
  recentTracks: Track[];
  isPlaying: boolean;
  isBuffering: boolean;
  error: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  queueOpen: boolean;
  lyricsOpen: boolean;
  fullScreenOpen: boolean;
  fullScreenTab: FullScreenTab;
  seekRequest: number | null;
  contextType: string;
  contextId: string | null;

  playTrack: (track: Track, queue?: Track[], context?: { type?: string; id?: string }) => void;
  togglePlay: () => void;
  setPlaying: (val: boolean) => void;
  setBuffering: (val: boolean) => void;
  setError: (err: string | null) => void;
  setProgress: (currentTime: number, duration?: number) => void;
  requestSeek: (seconds: number) => void;
  clearSeekRequest: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addToQueue: (track: Track) => void;
  playNext: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (from: number, to: number) => void;
  clearUpcomingQueue: () => void;
  toggleQueueOpen: (open?: boolean) => void;
  toggleLyricsOpen: (open?: boolean) => void;
  openFullScreen: (tab?: FullScreenTab) => void;
  closeFullScreen: () => void;
  setFullScreenTab: (tab: FullScreenTab) => void;
  syncExternalPlayback: (track: Track, positionSec: number, isPlaying: boolean) => void;
}

export const usePlayerStore = create<PlayerState>()(
  persist(
    (set, get) => ({
      currentTrack: null,
      queue: [],
      queueIndex: -1,
      recentTracks: [],
      isPlaying: false,
      isBuffering: false,
      error: null,
      currentTime: 0,
      duration: 0,
      volume: 0.8,
      muted: false,
      shuffle: false,
      repeatMode: 'off',
      queueOpen: false,
      lyricsOpen: false,
      fullScreenOpen: false,
      fullScreenTab: 'artwork',
      seekRequest: null,
      contextType: 'catalog',
      contextId: null,

      playTrack: (track, providedQueue, context) => {
        const state = get();
        const queue = providedQueue && providedQueue.length > 0 ? providedQueue : [track];
        const idx = queue.findIndex((t) => t.id === track.id);
        const queueIndex = idx >= 0 ? idx : 0;
        const normalizedQueue = idx >= 0 ? queue : [track, ...queue];

        const recent = [
          track,
          ...state.recentTracks.filter((t) => t.id !== track.id),
        ].slice(0, 25);

        set({
          currentTrack: track,
          queue: normalizedQueue,
          queueIndex,
          recentTracks: recent,
          isPlaying: true,
          isBuffering: true,
          error: null,
          currentTime: 0,
          duration: track.duration || 0,
          contextType: context?.type || 'catalog',
          contextId: context?.id || null,
        });
      },

      togglePlay: () => {
        const { currentTrack, isPlaying } = get();
        if (!currentTrack) return;
        set({ isPlaying: !isPlaying, error: null });
      },

      setPlaying: (isPlaying) => set({ isPlaying }),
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

      nextTrack: () => {
        const { queue, queueIndex, shuffle, repeatMode, currentTrack, recentTracks } = get();
        if (queue.length === 0) return;

        if (repeatMode === 'one' && currentTrack) {
          set({ seekRequest: 0, currentTime: 0, isPlaying: true });
          return;
        }

        let nextIdx: number;
        if (shuffle && queue.length > 1) {
          do {
            nextIdx = Math.floor(Math.random() * queue.length);
          } while (nextIdx === queueIndex);
        } else {
          nextIdx = queueIndex + 1;
        }

        if (nextIdx >= queue.length) {
          if (repeatMode === 'all') {
            nextIdx = 0;
          } else {
            set({ isPlaying: false });
            return;
          }
        }

        const next = queue[nextIdx];
        if (!next) return;
        set({
          currentTrack: next,
          queueIndex: nextIdx,
          recentTracks: [next, ...recentTracks.filter((t) => t.id !== next.id)].slice(0, 25),
          isPlaying: true,
          isBuffering: true,
          error: null,
          currentTime: 0,
          duration: next.duration || 0,
        });
      },

      prevTrack: () => {
        const { currentTime, queue, queueIndex, repeatMode, recentTracks } = get();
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
          currentTrack: prev,
          queueIndex: prevIdx,
          recentTracks: [prev, ...recentTracks.filter((t) => t.id !== prev.id)].slice(0, 25),
          isPlaying: true,
          isBuffering: true,
          error: null,
          currentTime: 0,
          duration: prev.duration || 0,
        });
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

      addToQueue: (track) =>
        set((s) => {
          if (!s.currentTrack) {
            return {
              currentTrack: track,
              queue: [track],
              queueIndex: 0,
              isPlaying: true,
              duration: track.duration || 0,
            };
          }
          return { queue: [...s.queue, track] };
        }),

      playNext: (track) =>
        set((s) => {
          if (!s.currentTrack) {
            return {
              currentTrack: track,
              queue: [track],
              queueIndex: 0,
              isPlaying: true,
              duration: track.duration || 0,
            };
          }
          const nextQueue = [...s.queue];
          nextQueue.splice(s.queueIndex + 1, 0, track);
          return { queue: nextQueue };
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
          if (!s.currentTrack) return { queue: [], queueIndex: -1 };
          return { queue: [s.currentTrack], queueIndex: 0 };
        }),

      toggleQueueOpen: (open) =>
        set((s) => {
          const next = open !== undefined ? open : !s.queueOpen;
          return { queueOpen: next, lyricsOpen: next ? false : s.lyricsOpen };
        }),

      toggleLyricsOpen: (open) =>
        set((s) => {
          const next = open !== undefined ? open : !s.lyricsOpen;
          return { lyricsOpen: next, queueOpen: next ? false : s.queueOpen };
        }),

      openFullScreen: (tab = 'artwork') =>
        set({ fullScreenOpen: true, fullScreenTab: tab }),

      closeFullScreen: () => set({ fullScreenOpen: false }),

      setFullScreenTab: (fullScreenTab) => set({ fullScreenTab }),

      syncExternalPlayback: (track, positionSec, isPlaying) => {
        const state = get();
        const trackChanged = state.currentTrack?.id !== track.id;
        set({
          currentTrack: track,
          queue: trackChanged ? [track] : state.queue,
          queueIndex: trackChanged ? 0 : state.queueIndex,
          isPlaying,
          error: null,
          duration: track.duration || state.duration,
          seekRequest: positionSec,
          currentTime: positionSec,
        });
      },
    }),
    {
      name: 'sonora-player-v1',
      partialize: (state) => ({
        currentTrack: state.currentTrack,
        queue: state.queue.slice(0, 50),
        queueIndex: state.queueIndex,
        recentTracks: state.recentTracks.slice(0, 20),
        volume: state.volume,
        muted: state.muted,
        shuffle: state.shuffle,
        repeatMode: state.repeatMode,
        currentTime: state.currentTime,
      }),
    },
  ),
);
