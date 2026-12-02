'use client';

import React, { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Flame, Clock, Play, Loader2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { SongRow } from '@/components/music/SongRow';
import { ApiSetupNotice } from '@/components/music/ApiSetupNotice';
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

  const { data, isFetching } = useQuery({
    queryKey: ['popular-music', selectedChart, selectedGenre],
    queryFn: () =>
      apiFetch<{
        id: string;
        title: string;
        regionCode: string;
        items: YouTubeSong[];
        updatedAt: string;
        sourceType: string;
        apiConfigured: boolean;
        warning?: string;
      }>(`/discovery/popular?${qs.toString()}`),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A855F7] uppercase tracking-widest">
            <Flame className="w-3.5 h-3.5" /> Official YouTube Music Charts &amp; Regional Feeds
          </span>
          <h1 className="text-2xl sm:text-3xl font-black text-[#F7F4FF] mt-1">
            {data?.title || 'Popular & Trending'}
          </h1>
          {data?.updatedAt && (
            <p className="text-xs text-[#A196B5] mt-1 inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#A855F7]" />
              Updated {new Date(data.updatedAt).toLocaleString()} • Source:{' '}
              {data.sourceType === 'youtube_most_popular'
                ? 'YouTube Most Popular Music API'
                : 'YouTube Regional Music Discovery'}
            </p>
          )}
        </div>

        {data?.items && data.items.length > 0 && (
          <button
            onClick={() => playSong(data.items[0], data.items, { type: 'popular' })}
            className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-white text-xs font-bold inline-flex items-center gap-2 transition shrink-0"
          >
            <Play className="w-4 h-4 fill-current" /> Play All
          </button>
        )}
      </div>

      <ApiSetupNotice apiConfigured={data?.apiConfigured} warning={data?.warning} />

      {/* Regional Chart Tabs */}
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {CHARTS.map((c) => (
            <button
              key={c.id}
              onClick={() => {
                setSelectedGenre(null);
                setSelectedChart(c.id);
              }}
              className={`px-4 py-2 rounded-full text-xs font-semibold transition border ${
                !selectedGenre && selectedChart === c.id
                  ? 'bg-[#7C3AED] text-white border-[#A855F7]'
                  : 'bg-[#171020] text-[#A196B5] border-white/[0.07] hover:text-white'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Popular by Genre */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-[#A196B5] mr-1">By Genre:</span>
          {GENRE_CHARTS.map((g) => (
            <button
              key={g}
              onClick={() => setSelectedGenre(g)}
              className={`px-3 py-1 rounded-full text-[11px] font-medium transition ${
                selectedGenre === g
                  ? 'bg-[#A855F7] text-white'
                  : 'bg-white/[0.05] text-[#A196B5] hover:text-white'
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {/* Results List */}
      <div className="rounded-3xl bg-[#171020] border border-white/[0.07] p-4 sm:p-5">
        {isFetching ? (
          <div className="py-16 flex items-center justify-center gap-2 text-xs text-[#A196B5]">
            <Loader2 className="w-4 h-4 animate-spin text-[#A855F7]" /> Loading official YouTube
            music feed...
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
