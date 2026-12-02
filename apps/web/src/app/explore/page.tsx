'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Play } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { SongCard } from '@/components/music/SongCard';
import { ApiSetupNotice } from '@/components/music/ApiSetupNotice';
import { ErrorState } from '@/components/ui/StateViews';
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

  const { data: categoryData, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['discovery-category-items', selectedSlug, pageToken],
    queryFn: () => {
      const qs = new URLSearchParams({ limit: '16' });
      if (pageToken) qs.set('pageToken', pageToken);
      return apiFetch<{
        category: DiscoveryCategory;
        items: YouTubeSong[];
        nextPageToken: string | null;
        updatedAt: string;
        cached?: boolean;
        staleFallback?: boolean;
        apiConfigured: boolean;
        quotaExceeded?: boolean;
        errorCode?: string | null;
        warning?: string;
      }>(`/discovery/categories/${selectedSlug}?${qs.toString()}`);
    },
    enabled: Boolean(selectedSlug),
    staleTime: 60 * 60 * 1000,
  });

  const currentGroup = directory?.groups.find((g) => g.id === activeGroup);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#F7F4FF] tracking-tight">Explore</h1>
        <p className="text-xs sm:text-sm text-[#A196B5] mt-1">
          Global, Kyrgyz, Kazakh, Central Asian, and regional music worlds.
        </p>
      </div>

      <ApiSetupNotice
        apiConfigured={categoryData?.apiConfigured ?? directory?.apiConfigured}
        quotaExceeded={categoryData?.quotaExceeded}
        errorCode={categoryData?.errorCode}
        staleFallback={categoryData?.staleFallback}
      />

      {/* Region Groups */}
      <div className="flex flex-wrap gap-2">
        {(directory?.groups || []).map((group) => (
          <button
            type="button"
            key={group.id}
            onClick={() => {
              setActiveGroup(group.id);
              setPageToken(undefined);
              if (group.categories[0]) setSelectedSlug(group.categories[0].slug);
            }}
            className={`px-4 py-2 rounded-full text-xs font-semibold leading-none transition ${
              activeGroup === group.id
                ? 'bg-[#7C3AED] text-white tunify-btn-glow'
                : 'bg-white/[0.045] text-[#A196B5] hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            {group.title}
          </button>
        ))}
      </div>

      {/* Category Pills */}
      {currentGroup && (
        <div className="rounded-2xl bg-white/[0.025] p-4 space-y-3">
          <p className="text-xs text-[#A196B5]">{currentGroup.subtitle}</p>
          <div className="flex flex-wrap gap-2">
            {currentGroup.categories.map((cat) => (
              <button
                type="button"
                key={cat.slug}
                onClick={() => {
                  setSelectedSlug(cat.slug);
                  setPageToken(undefined);
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium leading-none transition ${
                  selectedSlug === cat.slug
                    ? 'bg-[#A855F7] text-white shadow-[0_0_18px_-4px_rgba(168,85,247,0.8)]'
                    : 'bg-white/[0.045] text-[#A196B5] hover:text-white hover:bg-white/[0.09]'
                }`}
              >
                {cat.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Selected Category Header */}
      {categoryData?.category && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#F7F4FF]">{categoryData.category.title}</h2>
            <p className="text-xs text-[#A196B5] mt-0.5">{categoryData.category.subtitle}</p>
          </div>
          {categoryData.items.length > 0 && (
            <button
              type="button"
              onClick={() => playSong(categoryData.items[0], categoryData.items, { type: 'discovery' })}
              className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-white text-xs font-semibold leading-none inline-flex items-center gap-2 tunify-btn-glow transition shrink-0"
            >
              <Play className="w-3.5 h-3.5 fill-current shrink-0" />
              <span>Play All</span>
            </button>
          )}
        </div>
      )}

      {isError ? (
        <ErrorState error={error} context="music" onRetry={() => refetch()} isRetrying={isFetching} />
      ) : isFetching ? (
        <div className="py-16 flex items-center justify-center gap-2 text-xs text-[#A196B5] leading-none">
          <Loader2 className="w-4 h-4 animate-spin text-[#A855F7] shrink-0" />
          <span>Loading category...</span>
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
                type="button"
                onClick={() => setPageToken(categoryData.nextPageToken || undefined)}
                className="px-6 py-2.5 rounded-full bg-white/[0.06] hover:bg-[#7C3AED] text-xs font-semibold text-white transition"
              >
                Load More
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="rounded-2xl bg-white/[0.025] p-10 text-center text-xs text-[#A196B5]">
          Select any category above to explore music.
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
