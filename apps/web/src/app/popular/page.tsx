'use client';

import React, { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Play, Loader2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { SongRow } from '@/components/music/SongRow';
import { ApiSetupNotice } from '@/components/music/ApiSetupNotice';
import { ErrorState } from '@/components/ui/StateViews';
import { usePlayerStore } from '@/store/player-store';
import { apiFetch } from '@/lib/api';
import type { YouTubeSong } from '@/types';

const CHARTS = [
  { id: 'worldwide', label: 'Worldwide' },
  { id: 'trending', label: 'Trending Today' },
  { id: 'kyrgyzstan', label: 'Kyrgyzstan' },
  { id: 'kazakhstan', label: 'Kazakhstan' },
  { id: 'uzbekistan', label: 'Uzbekistan' },
  { id: 'russia', label: 'Russia' },
  { id: 'usa', label: 'USA' },
  { id: 'south-korea', label: 'South Korea' },
];

const GENRE_CHARTS = ['Pop', 'Hip-Hop', 'Rap', 'R&B', 'Indie', 'Rock', 'Electronic', 'K-pop', 'Lo-fi', 'Latin'];

function PopularContent() {
  const searchParams = useSearchParams();
  const initialChart = searchParams.get('chart') || 'worldwide';
  const [selectedChart, setSelectedChart] = useState(initialChart);
  const [selectedGenre, setSelectedGenre] = useState<string | null>(null);
  const { playSong } = usePlayerStore();

  const qs = new URLSearchParams({ limit: '25' });
  if (selectedGenre) {
    qs.set('genre', selectedGenre);
  } else {
    qs.set('chart', selectedChart);
  }

  const { data, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['popular-music', selectedChart, selectedGenre],
    queryFn: () =>
      apiFetch<{
        id: string;
        title: string;
        regionCode: string;
        items: YouTubeSong[];
        updatedAt: string;
        sourceType: string;
        cached?: boolean;
        staleFallback?: boolean;
        apiConfigured: boolean;
        quotaExceeded?: boolean;
        errorCode?: string | null;
        warning?: string;
      }>(`/discovery/popular?${qs.toString()}`),
    staleTime: 60 * 60 * 1000,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F7F4FF] tracking-tight">
            {data?.title || 'Popular & Trending'}
          </h1>
          {data?.updatedAt && (
            <p className="text-xs text-[#A196B5] mt-1">
              Updated {new Date(data.updatedAt).toLocaleString()}
            </p>
          )}
        </div>

        {data?.items && data.items.length > 0 && (
          <button
            type="button"
            onClick={() => playSong(data.items[0], data.items, { type: 'popular' })}
            className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-white text-xs font-semibold leading-none inline-flex items-center gap-2 tunify-btn-glow transition shrink-0"
          >
            <Play className="w-3.5 h-3.5 fill-current shrink-0" />
            <span>Play All</span>
          </button>
        )}
      </div>

      <ApiSetupNotice
        apiConfigured={data?.apiConfigured}
        quotaExceeded={data?.quotaExceeded}
        errorCode={data?.errorCode}
        staleFallback={data?.staleFallback}
      />

      {/* Regional Chart Tabs */}
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {CHARTS.map((c) => (
            <button
              type="button"
              key={c.id}
              onClick={() => {
                setSelectedGenre(null);
                setSelectedChart(c.id);
              }}
              className={`px-4 py-2 rounded-full text-xs font-semibold leading-none transition ${
                !selectedGenre && selectedChart === c.id
                  ? 'bg-[#7C3AED] text-white tunify-btn-glow'
                  : 'bg-white/[0.045] text-[#A196B5] hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {GENRE_CHARTS.map((g) => (
            <button
              type="button"
              key={g}
              onClick={() => setSelectedGenre(g)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-medium leading-none transition ${
                selectedGenre === g
                  ? 'bg-[#A855F7] text-white shadow-[0_0_16px_-4px_rgba(168,85,247,0.8)]'
                  : 'bg-white/[0.035] text-[#A196B5] hover:text-white hover:bg-white/[0.07]'
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {/* Results List */}
      <div className="rounded-3xl bg-white/[0.025] p-3 sm:p-5">
        {isError ? (
          <ErrorState error={error} context="music" onRetry={() => refetch()} isRetrying={isFetching} compact />
        ) : isFetching ? (
          <div className="py-16 flex items-center justify-center gap-2 text-xs text-[#A196B5] leading-none">
            <Loader2 className="w-4 h-4 animate-spin text-[#A855F7] shrink-0" />
            <span>Loading chart...</span>
          </div>
        ) : data?.items && data.items.length > 0 ? (
          <div className="space-y-1">
            {data.items.map((song, i) => (
              <SongRow
                key={song.videoId}
                song={song}
                index={i}
                queue={data.items}
                contextType="popular"
              />
            ))}
          </div>
        ) : (
          <p className="text-xs text-[#A196B5] py-12 text-center">
            No items available for this selection yet.
          </p>
        )}
      </div>
    </div>
  );
}

export default function PopularPage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="p-8 text-xs text-[#A196B5]">Loading Popular...</div>}>
        <PopularContent />
      </Suspense>
    </AppShell>
  );
}
