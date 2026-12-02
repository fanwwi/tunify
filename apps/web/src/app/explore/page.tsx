'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Compass, Loader2, Play, Clock } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { SongCard } from '@/components/music/SongCard';
import { ApiSetupNotice } from '@/components/music/ApiSetupNotice';
import { usePlayerStore } from '@/store/player-store';
import { apiFetch } from '@/lib/api';
import type { DiscoveryCategory, DiscoveryGroup, YouTubeSong } from '@/types';

function ExploreContent() {
  const searchParams = useSearchParams();
  const initialGroup = (searchParams.get('group') as DiscoveryGroup['id']) || 'global';
  const initialCategory = searchParams.get('category') || '';

  const [activeGroup, setActiveGroup] = useState<DiscoveryGroup['id']>(initialGroup);
  const [selectedSlug, setSelectedSlug] = useState<string>(initialCategory);
  const [pageToken, setPageToken] = useState<string | undefined>(undefined);
  const { playSong } = usePlayerStore();

  const { data: directory } = useQuery({
    queryKey: ['discovery-categories'],
    queryFn: () =>
      apiFetch<{
        groups: Array<DiscoveryGroup & { categories: DiscoveryCategory[] }>;
        apiConfigured: boolean;
      }>('/discovery/categories'),
  });

  // Sync initial category or default first category in group
  useEffect(() => {
    if (!directory?.groups) return;
    if (selectedSlug) {
      const foundGroup = directory.groups.find((g) =>
        g.categories.some((c) => c.slug === selectedSlug),
      );
      if (foundGroup && foundGroup.id !== activeGroup) {
        setActiveGroup(foundGroup.id);
      }
      return;
    }
    const g = directory.groups.find((x) => x.id === activeGroup) || directory.groups[0];
    if (g?.categories?.[0]) {
      setSelectedSlug(g.categories[0].slug);
    }
  }, [directory, activeGroup, selectedSlug]);

  const { data: categoryData, isFetching } = useQuery({
    queryKey: ['discovery-category-items', selectedSlug, pageToken],
    queryFn: () => {
      const qs = new URLSearchParams({ limit: '16' });
      if (pageToken) qs.set('pageToken', pageToken);
      return apiFetch<{
        category: DiscoveryCategory;
        items: YouTubeSong[];
        nextPageToken: string | null;
        updatedAt: string;
        apiConfigured: boolean;
        warning?: string;
      }>(`/discovery/categories/${selectedSlug}?${qs.toString()}`);
    },
    enabled: Boolean(selectedSlug),
  });

  const currentGroup = directory?.groups.find((g) => g.id === activeGroup);

  return (
    <div className="space-y-6">
      <div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A855F7] uppercase tracking-widest">
          <Compass className="w-3.5 h-3.5" /> Lazy On-Demand Music Discovery Seed
        </span>
        <h1 className="text-2xl sm:text-3xl font-black text-[#F7F4FF] mt-1">
          Explore Global &amp; Regional Music
        </h1>
        <p className="text-xs sm:text-sm text-[#A196B5] mt-1">
          Categories load on demand as you explore — covering Global Music, Kyrgyz Music, Kazakh
          Music, Central Asia, and World Regions.
        </p>
      </div>

      <ApiSetupNotice
        apiConfigured={categoryData?.apiConfigured ?? directory?.apiConfigured}
        warning={categoryData?.warning}
      />

      {/* 5 Top-Level Region Groups */}
      <div className="flex flex-wrap gap-2">
        {(directory?.groups || []).map((group) => (
          <button
            key={group.id}
            onClick={() => {
              setActiveGroup(group.id);
              setPageToken(undefined);
              if (group.categories[0]) setSelectedSlug(group.categories[0].slug);
            }}
            className={`px-4 py-2 rounded-full text-xs font-bold transition border ${
              activeGroup === group.id
                ? 'bg-[#7C3AED] text-white border-[#A855F7] shadow-[0_0_16px_-4px_rgba(168,85,247,0.8)]'
                : 'bg-[#171020] text-[#A196B5] border-white/[0.07] hover:text-white'
            }`}
          >
            {group.title} ({group.categories.length})
          </button>
        ))}
      </div>

      {/* Category Pills inside Selected Group */}
      {currentGroup && (
        <div className="rounded-2xl bg-[#171020] border border-white/[0.07] p-4 space-y-3">
          <p className="text-xs text-[#A196B5]">{currentGroup.subtitle}</p>
          <div className="flex flex-wrap gap-2">
            {currentGroup.categories.map((cat) => (
              <button
                key={cat.slug}
                onClick={() => {
                  setSelectedSlug(cat.slug);
                  setPageToken(undefined);
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition ${
                  selectedSlug === cat.slug
                    ? 'bg-[#A855F7] text-white'
                    : 'bg-[#090710]/70 text-[#A196B5] hover:text-white border border-white/[0.06]'
                }`}
              >
                {cat.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Selected Category Header & Cards */}
      {categoryData?.category && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#F7F4FF]">{categoryData.category.title}</h2>
            <p className="text-xs text-[#A196B5]">{categoryData.category.subtitle}</p>
            {categoryData.updatedAt && (
              <p className="text-[11px] text-[#A196B5]/75 mt-1 inline-flex items-center gap-1">
                <Clock className="w-3 h-3" /> Refreshed{' '}
                {new Date(categoryData.updatedAt).toLocaleTimeString()}
              </p>
            )}
          </div>
          {categoryData.items.length > 0 && (
            <button
              onClick={() => playSong(categoryData.items[0], categoryData.items, { type: 'discovery' })}
              className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-white text-xs font-bold inline-flex items-center gap-2 transition shrink-0"
            >
              <Play className="w-4 h-4 fill-current" /> Play Category
            </button>
          )}
        </div>
      )}

      {isFetching ? (
        <div className="py-16 flex items-center justify-center gap-2 text-xs text-[#A196B5]">
          <Loader2 className="w-4 h-4 animate-spin text-[#A855F7]" /> Loading category from YouTube
          Data API...
        </div>
      ) : categoryData?.items && categoryData.items.length > 0 ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {categoryData.items.map((song) => (
              <SongCard
                key={song.videoId}
                song={song}
                queue={categoryData.items}
                contextType="discovery"
              />
            ))}
          </div>
          {categoryData.nextPageToken && (
            <div className="flex justify-center pt-2">
              <button
                onClick={() => setPageToken(categoryData.nextPageToken || undefined)}
                className="px-6 py-2.5 rounded-full bg-[#171020] hover:bg-[#7C3AED] border border-white/10 text-xs font-semibold text-white transition"
              >
                Load Next Page
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-10 text-center text-xs text-[#A196B5]">
          Select any category above to load curated YouTube music discoveries.
        </div>
      )}
    </div>
  );
}

export default function ExplorePage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="p-8 text-xs text-[#A196B5]">Loading Explore...</div>}>
        <ExploreContent />
      </Suspense>
    </AppShell>
  );
}
