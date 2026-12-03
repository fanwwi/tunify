'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { SongCard } from '@/components/music/SongCard';
import { SmartShuffleLauncher } from '@/components/music/SmartShuffleLauncher';
import { ApiSetupNotice } from '@/components/music/ApiSetupNotice';
import { ErrorState } from '@/components/ui/StateViews';
import { useAuthStore } from '@/store/auth-store';
import { useLocaleStore } from '@/store/locale-store';
import { getFriendlyMessage } from '@/lib/error-handler';
import { apiFetch } from '@/lib/api';
import type { DiscoveryCategory, YouTubeArtistSummary, YouTubeSong } from '@/types';

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

interface HomeFeedResponse {
  apiConfigured: boolean;
  quotaExceeded?: boolean;
  errorCode?: string | null;
  staleFallback?: boolean;
  warning?: string;
  updatedAt: string;
  sections: {
    globalTrending: YouTubeSong[];
    kyrgyzMusic: YouTubeSong[];
    kazakhMusic: YouTubeSong[];
    centralAsianDiscoveries: YouTubeSong[];
    newReleases: YouTubeSong[];
    popularArtists: YouTubeArtistSummary[];
  };
  featuredCategories: DiscoveryCategory[];
}

export default function HomePage() {
  const { user } = useAuthStore();
  const locale = useLocaleStore((s) => s.locale);

  const { data: home, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['discovery-home'],
    queryFn: () => apiFetch<HomeFeedResponse>('/discovery/home'),
    staleTime: 30 * 60 * 1000,
  });

  const { data: recommended } = useQuery({
    queryKey: ['recommended-for-you', user?.id],
    queryFn: () =>
      apiFetch<{ items: YouTubeSong[]; warning?: string }>('/smart-shuffle/recommended-for-you?limit=8'),
    staleTime: 20 * 60 * 1000,
    enabled: Boolean(home),
  });

  const { data: discoverWeekly } = useQuery({
    queryKey: ['discover-weekly', user?.id],
    queryFn: () =>
      apiFetch<{ items: YouTubeSong[]; subtitle?: string }>('/smart-shuffle/discover-weekly?limit=8'),
    staleTime: 20 * 60 * 1000,
    enabled: Boolean(home),
  });

  const renderSongGrid = (
    title: string,
    subtitle: string,
    songs: YouTubeSong[] | undefined,
    href: string,
    contextType: string,
  ) => {
    if (!songs || songs.length === 0) return null;
    return (
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF] tracking-tight">{title}</h2>
            <p className="text-xs text-[#A196B5] mt-0.5">{subtitle}</p>
          </div>
          <Link
            href={href}
            className="text-xs font-medium text-[#D8B4FE] hover:text-white inline-flex items-center gap-1.5 leading-none shrink-0 transition"
          >
            <span>See all</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {songs.slice(0, 8).map((song) => (
            <SongCard key={song.videoId} song={song} queue={songs} contextType={contextType} />
          ))}
        </div>
      </section>
    );
  };

  return (
    <AppShell>
      <div className="space-y-9">
        {/* Clean Greeting Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#F7F4FF] tracking-tight">
              {getGreeting()}
              {user?.profile?.displayName ? `, ${user.profile.displayName}` : ''}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/popular"
              className="px-3.5 sm:px-4 py-2 rounded-full bg-white/[0.045] hover:bg-white/[0.09] text-xs font-medium leading-none text-[#D8B4FE] inline-flex items-center transition"
            >
              Popular Charts
            </Link>
            <Link
              href="/explore"
              className="px-3.5 sm:px-4 py-2 rounded-full bg-white/[0.045] hover:bg-white/[0.09] text-xs font-medium leading-none text-[#F7F4FF] inline-flex items-center transition"
            >
              All Regions
            </Link>
          </div>
        </div>

        <ApiSetupNotice
          apiConfigured={home?.apiConfigured}
          quotaExceeded={home?.quotaExceeded}
          errorCode={home?.errorCode}
          staleFallback={home?.staleFallback}
        />

        <SmartShuffleLauncher />

        {/* Quick Regional & Genre Discovery Cards */}
        {home?.featuredCategories && home.featuredCategories.length > 0 && (
          <section className="space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#F7F4FF] tracking-tight">Browse Worlds</h2>
              <Link
                href="/explore"
                className="text-xs font-medium text-[#D8B4FE] hover:text-white inline-flex items-center gap-1.5 leading-none transition"
              >
                <span>All Categories</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-3">
              {home.featuredCategories.map((cat) => (
                <Link
                  key={cat.slug}
                  href={`/explore?category=${cat.slug}`}
                  className="group rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] p-3 sm:p-4 transition flex flex-col justify-between min-h-[78px] min-w-0"
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{
                      backgroundColor: cat.accentColor,
                      boxShadow: `0 0 12px ${cat.accentColor}`,
                    }}
                  />
                  <div className="mt-3">
                    <p className="text-xs font-semibold text-[#F7F4FF] group-hover:text-[#D8B4FE] truncate">
                      {cat.title}
                    </p>
                    <p className="text-[11px] text-[#A196B5] truncate mt-0.5">{cat.groupTitle}</p>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {isLoading && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="h-56 rounded-2xl bg-white/[0.03] animate-pulse"
              />
            ))}
          </div>
        )}

        {renderSongGrid(
          'Made For You',
          'Personalized recommendations based on your taste',
          recommended?.items,
          '/smart-shuffle',
          'smart_shuffle',
        )}

        {renderSongGrid(
          'Global Trending',
          'Popular music trending worldwide',
          home?.sections?.globalTrending,
          '/popular?chart=worldwide',
          'popular',
        )}

        {renderSongGrid(
          'Kyrgyz Music',
          'Kyrgyz pop, rap, folk, and new releases',
          home?.sections?.kyrgyzMusic,
          '/explore?group=kyrgyz',
          'discovery',
        )}

        {renderSongGrid(
          'Kazakh Music',
          'Q-Pop, Kazakh hip-hop, indie, and trending hits',
          home?.sections?.kazakhMusic,
          '/explore?group=kazakh',
          'discovery',
        )}

        {renderSongGrid(
          'Central Asian Discoveries',
          'Uzbek, Tajik, Turkish, and regional highlights',
          home?.sections?.centralAsianDiscoveries,
          '/explore?group=central_asia',
          'discovery',
        )}

        {/* Popular Artists */}
        {home?.sections?.popularArtists && home.sections.popularArtists.length > 0 && (
          <section className="space-y-4">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF] tracking-tight">
                Popular Artists
              </h2>
              <p className="text-xs text-[#A196B5] mt-0.5">
                Featured across global and regional feeds
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
              {home.sections.popularArtists.slice(0, 6).map((artist) => (
                <Link
                  key={artist.channelId}
                  href={`/channel/${artist.channelId}?name=${encodeURIComponent(artist.name)}`}
                  className="group rounded-2xl bg-white/[0.025] hover:bg-white/[0.06] p-3 sm:p-4 text-center transition min-w-0"
                >
                  <div className="w-16 h-16 min-[360px]:w-20 min-[360px]:h-20 mx-auto rounded-full overflow-hidden mb-2.5 sm:mb-3 bg-[#0D0916] shadow-[0_0_24px_-8px_rgba(168,85,247,0.45)]">
                    {artist.thumbnailUrl ? (
                      <img
                        src={artist.thumbnailUrl}
                        alt={artist.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-lg font-bold text-[#D8B4FE]">
                        {artist.name.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-[#F7F4FF] truncate">{artist.name}</p>
                </Link>
              ))}
            </div>
          </section>
        )}

        {renderSongGrid(
          'New Releases',
          'Fresh official music videos and premieres',
          home?.sections?.newReleases,
          '/explore?category=new-music',
          'discovery',
        )}

        {discoverWeekly?.items && discoverWeekly.items.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF] tracking-tight">
                  Discover Weekly
                </h2>
                <p className="text-xs text-[#A196B5] mt-0.5">
                  {discoverWeekly.subtitle || 'New artists and songs selected for you'}
                </p>
              </div>
              <Link
                href="/library"
                className="text-xs font-medium text-[#D8B4FE] hover:text-white inline-flex items-center gap-1.5 leading-none transition"
              >
                <span>Open Library</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {discoverWeekly.items.slice(0, 4).map((song) => (
                <SongCard
                  key={song.videoId}
                  song={song}
                  queue={discoverWeekly.items}
                  contextType="smart_shuffle"
                />
              ))}
            </div>
          </section>
        )}

        {isError && (
          <ErrorState error={error} context="music" onRetry={() => refetch()} isRetrying={isFetching} />
        )}

        {!isLoading &&
          !isError &&
          (!home?.sections?.globalTrending?.length && !home?.sections?.kyrgyzMusic?.length) && (
            <div className="rounded-3xl bg-white/[0.025] p-10 text-center">
              <p className="text-sm font-medium text-[#A196B5]">
                {getFriendlyMessage('music_load', locale)}
              </p>
            </div>
          )}
      </div>
    </AppShell>
  );
}
