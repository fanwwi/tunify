'use client';

import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, Play, Trash2, ArrowUp, ArrowDown, Sparkles, Loader2 } from 'lucide-react';
import { usePlayerStore } from '@/store/player-store';
import { formatDuration } from '@/lib/format';

export function QueueDrawer() {
  const {
    queueOpen,
    toggleQueueOpen,
    currentSong,
    queue,
    queueIndex,
    smartShuffleActive,
    smartShuffleMode,
    smartShuffleLoading,
    autoplaySimilar,
    similarLoading,
    playSong,
    removeFromQueue,
    moveQueueItem,
    clearUpcomingQueue,
    extendSmartShuffleQueue,
    extendSimilarQueue,
    toggleAutoplaySimilar,
  } = usePlayerStore();

  const upcoming = queue.slice(queueIndex + 1);

  return (
    <AnimatePresence>
      {queueOpen && (
        <motion.aside
          initial={{ x: 380, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 380, opacity: 0 }}
          transition={{ type: 'spring', damping: 28, stiffness: 260 }}
          className="fixed top-0 right-0 bottom-[58px] md:bottom-[84px] z-40 w-full sm:w-96 bg-[#140E20]/98 backdrop-blur-2xl flex flex-col shadow-2xl"
        >
          <div className="p-3.5 sm:p-4 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#F7F4FF] flex items-center gap-2">
                <span>Play Queue</span>
                {smartShuffleActive && (
                  <span className="px-2 py-0.5 rounded-full bg-[#7C3AED]/25 text-[#D8B4FE] text-[10px] font-medium truncate">
                    {smartShuffleMode.replace(/_/g, ' ')}
                  </span>
                )}
              </h2>
              <p className="text-[11px] text-[#A196B5]">{queue.length} songs in session</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {upcoming.length > 0 && (
                <button
                  type="button"
                  onClick={clearUpcomingQueue}
                  className="px-2.5 py-1 rounded-lg text-[11px] text-[#A196B5] hover:text-rose-400 hover:bg-white/[0.05] transition"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => toggleQueueOpen(false)}
                className="p-1.5 rounded-lg text-[#A196B5] hover:text-white hover:bg-white/[0.05] inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-3 sm:px-4 pb-4 space-y-5">
            {currentSong && (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A196B5] mb-2">
                  Now Playing
                </p>
                <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#7C3AED]/18">
                  <img
                    src={currentSong.thumbnailUrl}
                    alt={currentSong.title}
                    className="w-10 h-10 rounded-lg object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#F7F4FF] truncate">
                      {currentSong.title}
                    </p>
                    <p className="text-[11px] text-[#D8B4FE] truncate">{currentSong.artist}</p>
                  </div>
                  <span className="hidden min-[340px]:inline text-[11px] tabular-nums text-[#A196B5] shrink-0">
                    {formatDuration(currentSong.durationSec)}
                  </span>
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-[#A196B5]">
                  Up Next ({upcoming.length})
                </p>
                {smartShuffleActive ? (
                  <button
                    onClick={() => extendSmartShuffleQueue()}
                    disabled={smartShuffleLoading}
                    className="text-[11px] text-[#D8B4FE] hover:text-white inline-flex items-center gap-1"
                  >
                    {smartShuffleLoading ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3" />
                    )}
                    Add more picks
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={toggleAutoplaySimilar}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-medium transition ${
                        autoplaySimilar
                          ? 'bg-[#7C3AED]/25 text-[#D8B4FE]'
                          : 'bg-white/[0.06] text-[#A196B5] hover:text-white'
                      }`}
                      title="Automatically queue similar songs"
                    >
                      Auto-queue {autoplaySimilar ? 'ON' : 'OFF'}
                    </button>
                    {currentSong && (
                      <button
                        type="button"
                        onClick={() => void extendSimilarQueue()}
                        disabled={similarLoading}
                        className="text-[11px] text-[#D8B4FE] hover:text-white inline-flex items-center gap-1"
                      >
                        {similarLoading ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Sparkles className="w-3 h-3" />
                        )}
                        Similar
                      </button>
                    )}
                  </div>
                )}
              </div>

              {upcoming.length === 0 ? (
                <p className="text-xs text-[#A196B5] py-6 text-center">
                  No upcoming songs in queue. Start Smart Shuffle or pick any song to build your
                  rotation.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {upcoming.map((song, relIdx) => {
                    const realIdx = queueIndex + 1 + relIdx;
                    return (
                      <div
                        key={`${song.videoId}-${realIdx}`}
                        className="group flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.04] transition"
                      >
                        <button
                          onClick={() => playSong(song, queue)}
                          className="relative w-10 h-10 rounded-lg overflow-hidden shrink-0"
                        >
                          <img
                            src={song.thumbnailUrl}
                            alt={song.title}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                            <Play className="w-3.5 h-3.5 text-white fill-current" />
                          </span>
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-[#F7F4FF] truncate">{song.title}</p>
                          <p className="text-[11px] text-[#A196B5] truncate">{song.artist}</p>
                          {song.recommendationReason && (
                            <p className="text-[10px] text-[#A855F7]/90 truncate">
                              {song.recommendationReason}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition shrink-0">
                          <button
                            onClick={() => moveQueueItem(realIdx, Math.max(queueIndex + 1, realIdx - 1))}
                            className="p-1 text-[#A196B5] hover:text-white"
                            title="Move up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => moveQueueItem(realIdx, Math.min(queue.length - 1, realIdx + 1))}
                            className="p-1 text-[#A196B5] hover:text-white"
                            title="Move down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => removeFromQueue(realIdx)}
                            className="p-1 text-[#A196B5] hover:text-rose-400"
                            title="Remove"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
