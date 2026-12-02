'use client';

import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  X,
  Trash2,
  ArrowUp,
  ArrowDown,
  Play,
  History,
  ListMusic,
  Sparkles,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { usePlayerStore } from '@/store/player-store';
import { apiFetch } from '@/lib/api';
import { formatDuration, getFallbackGradient } from '@/lib/format';
import type { Track } from '@/types';

export function QueueDrawer() {
  const {
    queueOpen,
    toggleQueueOpen,
    currentTrack,
    queue,
    queueIndex,
    recentTracks,
    playTrack,
    removeFromQueue,
    moveQueueItem,
    clearUpcomingQueue,
    addToQueue,
  } = usePlayerStore();

  const [tab, setTab] = useState<'queue' | 'recent' | 'similar'>('queue');

  const { data: similarTracks } = useQuery({
    queryKey: ['similar-tracks', currentTrack?.id],
    queryFn: () => apiFetch<Track[]>(`/recommendations/similar/${currentTrack!.id}?limit=8`),
    enabled: Boolean(queueOpen && currentTrack?.id && tab === 'similar'),
  });

  const upcoming = queue
    .map((track, idx) => ({ track, idx }))
    .filter(({ idx }) => idx > queueIndex);

  return (
    <AnimatePresence>
      {queueOpen && (
        <motion.aside
          initial={{ x: 360, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 360, opacity: 0 }}
          transition={{ type: 'spring', damping: 28, stiffness: 260 }}
          className="fixed top-0 right-0 bottom-20 z-30 w-full sm:w-88 bg-[#171020]/98 border-l border-white/[0.08] backdrop-blur-2xl flex flex-col"
        >
          <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.07]">
            <h2 className="font-semibold text-sm tracking-wide text-[#F7F4FF]">Playback Queue</h2>
            <button
              onClick={() => toggleQueueOpen(false)}
              className="p-1.5 rounded-lg text-[#A196B5] hover:text-white hover:bg-white/5 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex gap-1 p-2 border-b border-white/[0.06] bg-[#090710]/40">
            {[
              { id: 'queue', label: 'Queue', icon: ListMusic },
              { id: 'recent', label: 'Recent', icon: History },
              { id: 'similar', label: 'Similar', icon: Sparkles },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id as 'queue' | 'recent' | 'similar')}
                  className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                    tab === item.id
                      ? 'bg-[#7C3AED]/20 text-[#A855F7]'
                      : 'text-[#A196B5] hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {tab === 'queue' && (
              <>
                {currentTrack && (
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-[#A196B5] mb-2">
                      Now Playing
                    </p>
                    <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#7C3AED]/10 border border-[#A855F7]/25">
                      <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0">
                        {currentTrack.coverUrl ? (
                          <img src={currentTrack.coverUrl} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <div className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(currentTrack.id)}`} />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#A855F7] truncate">{currentTrack.title}</p>
                        <p className="text-[11px] text-[#A196B5] truncate">{currentTrack.artist.name}</p>
                      </div>
                      <span className="text-[11px] text-[#A196B5] tabular-nums">
                        {formatDuration(currentTrack.duration)}
                      </span>
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-[11px] uppercase tracking-wider text-[#A196B5]">
                      Up Next ({upcoming.length})
                    </p>
                    {upcoming.length > 0 && (
                      <button
                        onClick={clearUpcomingQueue}
                        className="text-[11px] text-[#A196B5] hover:text-rose-400 transition"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {upcoming.length === 0 ? (
                    <p className="text-xs text-[#A196B5] py-8 text-center">
                      No upcoming tracks in queue.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {upcoming.map(({ track, idx }) => (
                        <div
                          key={`${track.id}-${idx}`}
                          className="group flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.04] transition"
                        >
                          <button
                            onClick={() => playTrack(track, queue)}
                            className="relative w-9 h-9 rounded-md overflow-hidden shrink-0"
                          >
                            {track.coverUrl ? (
                              <img src={track.coverUrl} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <div className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(track.id)}`} />
                            )}
                            <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                              <Play className="w-3.5 h-3.5 text-white fill-current" />
                            </span>
                          </button>

                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-[#F7F4FF] truncate">{track.title}</p>
                            <p className="text-[11px] text-[#A196B5] truncate">{track.artist.name}</p>
                          </div>

                          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition">
                            <button
                              onClick={() => moveQueueItem(idx, Math.max(queueIndex + 1, idx - 1))}
                              className="p-1 text-[#A196B5] hover:text-white"
                              title="Move up"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => moveQueueItem(idx, Math.min(queue.length - 1, idx + 1))}
                              className="p-1 text-[#A196B5] hover:text-white"
                              title="Move down"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => removeFromQueue(idx)}
                              className="p-1 text-[#A196B5] hover:text-rose-400"
                              title="Remove"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === 'recent' && (
              <div className="space-y-1.5">
                {recentTracks.length === 0 ? (
                  <p className="text-xs text-[#A196B5] py-8 text-center">No recent playback yet.</p>
                ) : (
                  recentTracks.map((track) => (
                    <button
                      key={track.id}
                      onClick={() => playTrack(track, recentTracks)}
                      className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-white/[0.04] text-left transition"
                    >
                      <div className="w-9 h-9 rounded-md overflow-hidden shrink-0">
                        {track.coverUrl ? (
                          <img src={track.coverUrl} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <div className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(track.id)}`} />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-[#F7F4FF] truncate">{track.title}</p>
                        <p className="text-[11px] text-[#A196B5] truncate">{track.artist.name}</p>
                      </div>
                      <span className="text-[11px] text-[#A196B5]">{formatDuration(track.duration)}</span>
                    </button>
                  ))
                )}
              </div>
            )}

            {tab === 'similar' && (
              <div className="space-y-1.5">
                {!currentTrack ? (
                  <p className="text-xs text-[#A196B5] py-8 text-center">
                    Play a track to discover sonically similar tracks.
                  </p>
                ) : !similarTracks?.length ? (
                  <p className="text-xs text-[#A196B5] py-8 text-center">Finding similar tracks...</p>
                ) : (
                  similarTracks.map((track) => (
                    <div
                      key={track.id}
                      className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.04] transition"
                    >
                      <button
                        onClick={() => playTrack(track, similarTracks)}
                        className="w-9 h-9 rounded-md overflow-hidden shrink-0"
                      >
                        {track.coverUrl ? (
                          <img src={track.coverUrl} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <div className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(track.id)}`} />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-[#F7F4FF] truncate">{track.title}</p>
                        <p className="text-[11px] text-[#A196B5] truncate">{track.artist.name}</p>
                      </div>
                      <button
                        onClick={() => addToQueue(track)}
                        className="px-2 py-1 text-[11px] rounded-md bg-white/5 hover:bg-[#7C3AED]/20 hover:text-[#A855F7] text-[#A196B5] transition"
                      >
                        + Queue
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
