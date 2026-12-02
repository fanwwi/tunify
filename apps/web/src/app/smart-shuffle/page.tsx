'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Sparkles, Play, RefreshCw, Loader2, Sliders, CheckCircle2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { SongRow } from '@/components/music/SongRow';
import { ApiSetupNotice } from '@/components/music/ApiSetupNotice';
import { usePlayerStore } from '@/store/player-store';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api';
import type { SmartShuffleMode, SmartShuffleModeInfo, YouTubeSong } from '@/types';

const GENRES = [
  'Pop',
  'Hip-Hop',
  'Rap',
  'R&B',
  'Indie',
  'Alternative',
  'Rock',
  'Electronic',
  'Jazz',
  'Classical',
  'Soul',
  'Lo-fi',
  'Afrobeat',
  'Latin',
  'K-pop',
  'J-pop',
];

export default function SmartShufflePage() {
  const { playSong } = usePlayerStore();
  const { toast } = useToast();
  const [mode, setMode] = useState<SmartShuffleMode>('my_taste');
  const [genre, setGenre] = useState('Pop');
  const [refreshTick, setRefreshTick] = useState(0);

  const { data: modesData } = useQuery({
    queryKey: ['smart-shuffle-modes'],
    queryFn: () =>
      apiFetch<{ modes: SmartShuffleModeInfo[]; apiConfigured: boolean }>('/smart-shuffle/modes'),
  });

  const qs = new URLSearchParams({ mode, limit: '20' });
  if (mode === 'genre_mix') qs.set('genre', genre);

  const { data, isFetching } = useQuery({
    queryKey: ['smart-shuffle-preview', mode, mode === 'genre_mix' ? genre : '', refreshTick],
    queryFn: () =>
      apiFetch<{
        mode: SmartShuffleMode;
        modeInfo?: SmartShuffleModeInfo;
        items: YouTubeSong[];
        generatedAt: string;
        apiConfigured: boolean;
        warning?: string;
        tasteSignalsUsed: {
          topArtists: string[];
          topGenres: string[];
          topCountries: string[];
          recentCooldownCount: number;
        };
      }>(`/smart-shuffle/generate?${qs.toString()}`),
  });

  const handlePlayMix = () => {
    if (!data?.items?.length) {
      toast('No tracks available yet. Configure YOUTUBE_API_KEY for live Smart Shuffle.', 'info');
      return;
    }
    playSong(data.items[0], data.items, {
      type: 'smart_shuffle',
      smartShuffleMode: mode,
      genre: mode === 'genre_mix' ? genre : undefined,
    });
    toast(`Playing Smart Shuffle — ${data.modeInfo?.title || mode}`, 'success');
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A855F7] uppercase tracking-widest">
              <Sparkles className="w-3.5 h-3.5" /> Core Feature • Intelligent Recommendations
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-[#F7F4FF] mt-1">
              Smart Shuffle Studio
            </h1>
            <p className="text-xs sm:text-sm text-[#A196B5] mt-1 max-w-2xl">
              Not random shuffle — TUNIFY analyzes your favorites, replays, skips, genres, and
              regional preferences to interleave familiar songs with fresh artist discoveries.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setRefreshTick((t) => t + 1)}
              disabled={isFetching}
              className="px-4 py-2.5 rounded-full bg-[#171020] hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#D8B4FE] inline-flex items-center gap-1.5 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} /> Refresh Mix
            </button>
            <button
              onClick={handlePlayMix}
              disabled={!data?.items?.length}
              className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-white text-xs font-bold inline-flex items-center gap-2 transition shadow-[0_0_24px_-4px_rgba(168,85,247,0.8)] disabled:opacity-50"
            >
              <Play className="w-4 h-4 fill-current" /> Play Smart Queue
            </button>
          </div>
        </div>

        <ApiSetupNotice apiConfigured={data?.apiConfigured ?? modesData?.apiConfigured} warning={data?.warning} />

        {/* 8 Smart Shuffle Modes Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(modesData?.modes || []).map((m) => {
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                className={`text-left rounded-2xl p-4 border transition ${
                  active
                    ? 'bg-[#7C3AED]/20 border-[#A855F7] shadow-[0_0_24px_-8px_rgba(168,85,247,0.7)]'
                    : 'bg-[#171020] border-white/[0.07] hover:border-[#7C3AED]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/[0.07] text-[#D8B4FE]">
                    {m.badge}
                  </span>
                  {active && <CheckCircle2 className="w-4 h-4 text-[#A855F7]" />}
                </div>
                <p className="text-sm font-bold text-[#F7F4FF]">{m.title}</p>
                <p className="text-[11px] text-[#A196B5] mt-1 leading-relaxed">{m.description}</p>
              </button>
            );
          })}
        </div>

        {/* Genre picker when Genre Mix selected */}
        {mode === 'genre_mix' && (
          <div className="rounded-2xl bg-[#171020] border border-white/[0.07] p-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[#D8B4FE] inline-flex items-center gap-1.5 mr-2">
              <Sliders className="w-3.5 h-3.5 text-[#A855F7]" /> Genre:
            </span>
            {GENRES.map((g) => (
              <button
                key={g}
                onClick={() => setGenre(g)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition ${
                  genre === g
                    ? 'bg-[#7C3AED] text-white'
                    : 'bg-white/[0.05] text-[#A196B5] hover:text-white'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        )}

        {/* Active Taste Signals */}
        {data?.tasteSignalsUsed && (
          <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-[#D8B4FE]">Signals active:</span>
            {data.tasteSignalsUsed.topGenres.map((g) => (
              <span key={g} className="px-2.5 py-1 rounded-full bg-[#7C3AED]/15 text-[#D8B4FE]">
                Genre: {g}
              </span>
            ))}
            {data.tasteSignalsUsed.topArtists.map((a) => (
              <span key={a} className="px-2.5 py-1 rounded-full bg-white/[0.06] text-[#F7F4FF]">
                Artist: {a}
              </span>
            ))}
            {data.tasteSignalsUsed.topCountries.map((c) => (
              <span key={c} className="px-2.5 py-1 rounded-full bg-white/[0.06] text-[#A196B5]">
                Region: {c}
              </span>
            ))}
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300">
              Repeat cooldown: {data.tasteSignalsUsed.recentCooldownCount} recent tracks protected
            </span>
          </div>
        )}

        {/* Queue Preview */}
        <section className="rounded-3xl bg-[#171020] border border-white/[0.07] p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-[#F7F4FF]">
              Generated Smart Queue ({data?.items?.length || 0} songs)
            </h2>
            {isFetching && <Loader2 className="w-4 h-4 animate-spin text-[#A855F7]" />}
          </div>
          {data?.items && data.items.length > 0 ? (
            <div className="space-y-1">
              {data.items.map((song, idx) => (
                <SongRow
                  key={song.videoId}
                  song={song}
                  index={idx}
                  queue={data.items}
                  contextType="smart_shuffle"
                  showReason
                />
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#A196B5] py-10 text-center">
              {isFetching
                ? 'Analyzing your taste profile and building your Smart Shuffle queue...'
                : 'No songs loaded yet. Save favorites or configure YOUTUBE_API_KEY to generate live Smart Shuffle queues.'}
            </p>
          )}
        </section>
      </div>
    </AppShell>
  );
}
