'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Play, RefreshCw, Loader2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { SongRow } from '@/components/music/SongRow';
import { ApiSetupNotice } from '@/components/music/ApiSetupNotice';
import { ErrorState } from '@/components/ui/StateViews';
import { usePlayerStore } from '@/store/player-store';
import { useLocaleStore } from '@/store/locale-store';
import { useToast } from '@/components/providers/ToastProvider';
import { getFriendlyMessage } from '@/lib/error-handler';
import { apiFetch } from '@/lib/api';
import type { SmartShuffleMode, SmartShuffleModeInfo, YouTubeSong } from '@/types';

const GENRES = [
  'Pop', 'Hip-Hop', 'Rap', 'R&B', 'Indie', 'Alternative', 'Rock',
  'Electronic', 'Jazz', 'Classical', 'Soul', 'Lo-fi', 'Afrobeat',
  'Latin', 'K-pop', 'J-pop',
];

export default function SmartShufflePage() {
  const { playSong } = usePlayerStore();
  const locale = useLocaleStore((s) => s.locale);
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

  const { data, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['smart-shuffle-preview', mode, mode === 'genre_mix' ? genre : '', refreshTick],
    queryFn: () =>
      apiFetch<{
        mode: SmartShuffleMode;
        modeInfo?: SmartShuffleModeInfo;
        items: YouTubeSong[];
        generatedAt: string;
        apiConfigured: boolean;
        quotaExceeded?: boolean;
        errorCode?: string | null;
        warning?: string;
        tasteSignalsUsed: {
          topArtists: string[];
          topGenres: string[];
          topCountries: string[];
          recentCooldownCount: number;
        };
      }>(`/smart-shuffle/generate?${qs.toString()}`),
    staleTime: 15 * 60 * 1000,
  });

  const handlePlayMix = () => {
    if (!data?.items?.length) {
      toast(getFriendlyMessage('recommendations', locale), 'info');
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
            <h1 className="text-2xl sm:text-3xl font-bold text-[#F7F4FF] tracking-tight">
              Smart Shuffle
            </h1>
            <p className="text-xs sm:text-sm text-[#A196B5] mt-1 max-w-xl">
              Adapts to your favorites, replays, skips, genres, and regional listening.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              disabled={isFetching}
              className="px-4 py-2.5 rounded-full bg-white/[0.055] hover:bg-white/[0.1] text-xs font-medium leading-none text-[#D8B4FE] inline-flex items-center gap-2 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isFetching ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handlePlayMix}
              disabled={!data?.items?.length}
              className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-white text-xs font-semibold leading-none inline-flex items-center gap-2 transition tunify-btn-glow disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5 fill-current shrink-0" />
              <span>Play Queue</span>
            </button>
          </div>
        </div>

        <ApiSetupNotice
          apiConfigured={data?.apiConfigured ?? modesData?.apiConfigured}
          quotaExceeded={data?.quotaExceeded}
          errorCode={data?.errorCode}
        />

        {/* Modes Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(modesData?.modes || []).map((m) => {
            const active = mode === m.id;
            return (
              <button
                type="button"
                key={m.id}
                onClick={() => setMode(m.id)}
                className={`text-left rounded-2xl p-4 transition ${
                  active
                    ? 'bg-[#7C3AED]/22 shadow-[0_0_28px_-8px_rgba(168,85,247,0.75)]'
                    : 'bg-white/[0.025] hover:bg-white/[0.055]'
                }`}
              >
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#D8B4FE]/75">
                  {m.badge}
                </p>
                <p className="text-sm font-semibold text-[#F7F4FF] mt-1.5">{m.title}</p>
                <p className="text-[11px] text-[#A196B5] mt-1 leading-relaxed">{m.description}</p>
              </button>
            );
          })}
        </div>

        {/* Genre picker */}
        {mode === 'genre_mix' && (
          <div className="rounded-2xl bg-white/[0.025] p-4 flex flex-wrap items-center gap-2">
            {GENRES.map((g) => (
              <button
                type="button"
                key={g}
                onClick={() => setGenre(g)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium leading-none transition ${
                  genre === g
                    ? 'bg-[#7C3AED] text-white shadow-[0_0_18px_-4px_rgba(168,85,247,0.8)]'
                    : 'bg-white/[0.045] text-[#A196B5] hover:text-white'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        )}

        {/* Active Taste Signals */}
        {data?.tasteSignalsUsed && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {data.tasteSignalsUsed.topGenres.map((g) => (
              <span key={g} className="px-3 py-1 rounded-full bg-[#7C3AED]/15 text-[#D8B4FE]">
                {g}
              </span>
            ))}
            {data.tasteSignalsUsed.topArtists.map((a) => (
              <span key={a} className="px-3 py-1 rounded-full bg-white/[0.05] text-[#F7F4FF]">
                {a}
              </span>
            ))}
          </div>
        )}

        {/* Queue Preview */}
        <section className="rounded-3xl bg-white/[0.025] p-3 sm:p-5">
          <div className="flex items-center justify-between px-2 mb-3">
            <h2 className="text-sm font-semibold text-[#F7F4FF]">
              Smart Queue ({data?.items?.length || 0})
            </h2>
            {isFetching && <Loader2 className="w-4 h-4 animate-spin text-[#A855F7]" />}
          </div>
          {isError ? (
            <ErrorState
              error={error}
              context="recommendations"
              onRetry={() => refetch()}
              isRetrying={isFetching}
              compact
            />
          ) : data?.items && data.items.length > 0 ? (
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
                ? 'Building your Smart Shuffle queue...'
                : getFriendlyMessage('recommendations', locale)}
            </p>
          )}
        </section>
      </div>
    </AppShell>
  );
}
