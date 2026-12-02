'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Compass, Flame, Sparkles, UserCheck, Disc3 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { SongCard } from '@/components/music/SongCard';
import { SmartShuffleLauncher } from '@/components/music/SmartShuffleLauncher';
import { ApiSetupNotice } from '@/components/music/ApiSetupNotice';
import { useAuthStore } from '@/store/auth-store';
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

  const { data: home, isLoading } = useQuery({
    queryKey: ['discovery-home'],
    queryFn: () => apiFetch<HomeFeedResponse>('/discovery/home'),
  });

  const { data: recommended } = useQuery({
    queryKey: ['recommended-for-you', user?.id],
    queryFn: () =>
      apiFetch<{ items: YouTubeSong[]; warning?: string }>('/smart-shuffle/recommended-for-you?limit=8'),
  });

  const { data: discoverWeekly } = useQuery({
    queryKey: ['discover-weekly', user?.id],
    queryFn: () =>
      apiFetch<{ items: YouTubeSong[]; subtitle?: string }>('/smart-shuffle/discover-weekly?limit=8'),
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
            className="text-xs font-semibold text-[#D8B4FE] hover:text-white inline-flex items-center gap-1 shrink-0 transition"
          >
            See all <ArrowRight className="w-3.5 h-3.5" />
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
      <div className="space-y-8">
        {/* Greeting Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#A855F7]">
              TUNIFY 5.0 • Global Music Discovery
            </p>
            <h1 className="text-2xl sm:text-3xl font-black text-[#F7F4FF] mt-1">
              {getGreeting()}
              {user?.profile?.displayName ? `, ${user.profile.displayName}` : ''}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/popular"
              className="px-3.5 py-2 rounded-full bg-[#171020] hover:bg-white/10 border border-white/[0.08] text-xs font-medium text-[#D8B4FE] inline-flex items-center gap-1.5 transition"
            >
              <Flame className="w-3.5 h-3.5 text-[#A855F7]" /> Popular Charts
            </Link>
            <Link
              href="/explore"
              className="px-3.5 py-2 rounded-full bg-[#171020] hover:bg-white/10 border border-white/[0.08] text-xs font-medium text-[#F7F4FF] inline-flex items-center gap-1.5 transition"
            >
              <Compass className="w-3.5 h-3.5 text-[#A855F7]" /> All Regions
            </Link>
          </div>
        </div>

        {/* Transparent API Setup / Quota Notice if needed */}
        <ApiSetupNotice apiConfigured={home?.apiConfigured} warning={home?.warning} />

        {/* Smart Shuffle Hero Launcher */}
        <SmartShuffleLauncher />

        {/* Quick Regional & Genre Discovery Cards (always interactive — lazy load on click!) */}
        {home?.featuredCategories && home.featuredCategories.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#F7F4FF]">Browse Music Worlds</h2>
              <Link
                href="/explore"
                className="text-xs font-semibold text-[#D8B4FE] hover:text-white inline-flex items-center gap-1"
              >
                48+ Categories <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {home.featuredCategories.map((cat) => (
                <Link
                  key={cat.slug}
                  href={`/explore?category=${cat.slug}`}
                  className="group rounded-2xl bg-[#171020] hover:bg-[#1E152B] border border-white/[0.07] hover:border-[#7C3AED]/50 p-3.5 transition flex flex-col justify-between min-h-[86px]"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: cat.accentColor }}
                  />
                  <div className="mt-3">
                    <p className="text-xs font-bold text-[#F7F4FF] group-hover:text-[#D8B4FE] truncate">
                      {cat.title}
                    </p>
                    <p className="text-[10px] text-[#A196B5] truncate">{cat.groupTitle}</p>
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
                className="h-56 rounded-2xl bg-[#171020] border border-white/[0.05] animate-pulse"
              />
            ))}
          </div>
        )}

        {/* Made For You / Recommended For You */}
        {renderSongGrid(
          'Made For You',
          'Personalized recommendations powered by your TUNIFY Taste Profile',
          recommended?.items,
          '/smart-shuffle',
          'smart_shuffle',
        )}

        {/* Global Trending */}
        {renderSongGrid(
          'Global Trending',
          'Popular music videos trending worldwide on YouTube',
          home?.sections?.globalTrending,
          '/popular?chart=worldwide',
          'popular',
        )}

        {/* Kyrgyz Music */}
        {renderSongGrid(
          'Kyrgyz Music',
          'Kyrgyz pop, rap, folk, traditional komuz & new releases from Kyrgyzstan',
          home?.sections?.kyrgyzMusic,
          '/explore?group=kyrgyz',
          'discovery',
        )}

        {/* Kazakh Music */}
        {renderSongGrid(
          'Kazakh Music',
          'Q-Pop, Kazakh hip-hop, indie & trending hits from Kazakhstan',
          home?.sections?.kazakhMusic,
          '/explore?group=kazakh',
          'discovery',
        )}

        {/* Central Asian Discoveries */}
        {renderSongGrid(
          'Central Asian Discoveries',
          'Uzbek, Tajik, Turkish & regional Central Asian highlights',
          home?.sections?.centralAsianDiscoveries,
          '/explore?group=central_asia',
          'discovery',
        )}

        {/* Popular Artists */}
        {home?.sections?.popularArtists && home.sections.popularArtists.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF] flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-[#A855F7]" /> Popular Artists &amp; Channels
                </h2>
                <p className="text-xs text-[#A196B5] mt-0.5">
                  Artists featured across global and regional discovery feeds
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {home.sections.popularArtists.slice(0, 6).map((artist) => (
                <Link
                  key={artist.channelId}
                  href={`/channel/${artist.channelId}?name=${encodeURIComponent(artist.name)}`}
                  className="group rounded-2xl bg-[#171020] hover:bg-[#1E152B] border border-white/[0.06] hover:border-[#7C3AED]/40 p-4 text-center transition"
                >
                  <div className="w-20 h-20 mx-auto rounded-full overflow-hidden border-2 border-[#7C3AED]/30 mb-3 bg-[#090710]">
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
                  <p className="text-[10px] text-[#A196B5] mt-0.5">YouTube Artist</p>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* New Releases */}
        {renderSongGrid(
          'New Releases',
          'Fresh official music videos & recent premieres',
          home?.sections?.newReleases,
          '/explore?category=new-music',
          'discovery',
        )}

        {/* Discover Weekly */}
        {discoverWeekly?.items && discoverWeekly.items.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF] flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#A855F7]" /> Discover Weekly
                </h2>
                <p className="text-xs text-[#A196B5] mt-0.5">
                  {discoverWeekly.subtitle || 'New artists & songs selected for you'}
                </p>
              </div>
              <Link
                href="/library"
                className="text-xs font-semibold text-[#D8B4FE] hover:text-white inline-flex items-center gap-1"
              >
                Open Library <ArrowRight className="w-3.5 h-3.5" />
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

        {!isLoading &&
          (!home?.sections?.globalTrending?.length && !home?.sections?.kyrgyzMusic?.length) && (
            <div className="rounded-3xl bg-[#171020] border border-white/[0.07] p-8 text-center space-y-3">
              <Disc3 className="w-10 h-10 text-[#A855F7] mx-auto" />
              <h3 className="text-base font-bold text-[#F7F4FF]">
                Ready for Live YouTube Music Discovery
              </h3>
              <p className="text-xs text-[#A196B5] max-w-md mx-auto leading-relaxed">
                Configure <code className="text-[#D8B4FE]">YOUTUBE_API_KEY</code> in{' '}
                <code className="text-[#D8B4FE]">apps/api/.env</code> to load live Global Trending,
                Kyrgyz Music, Kazakh Music, Central Asian Discoveries, and personalized Smart
                Shuffle queues.
              </p>
            </div>
          )}
      </div>
    </AppShell>
  );
}
