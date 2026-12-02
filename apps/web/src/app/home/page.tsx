'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Sparkles, Play, Radio, Compass } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { usePlayerStore } from '@/store/player-store';
import {
  TrackCard,
  AlbumCard,
  ArtistCard,
  PlaylistCard,
  DailyMixCard,
  GenreCard,
} from '@/components/music/MediaCards';
import { TrackRow } from '@/components/music/TrackRow';
import type { AlbumSummary, ArtistSummary, DailyMix, Genre, PlaylistSummary, Track } from '@/types';

interface HomeFeed {
  recentlyPlayed: Track[];
  recentlyViewedAlbums: AlbumSummary[];
  madeForYou: Track[];
  trendingNow: Track[];
  fullStreamHighlights: Track[];
  popularAlbums: AlbumSummary[];
  newReleases: AlbumSummary[];
  popularArtists: ArtistSummary[];
  recommendedArtists: ArtistSummary[];
  popularGenres: Genre[];
  moodPlaylists: PlaylistSummary[];
  yourPlaylists: PlaylistSummary[];
  editorialPlaylists: PlaylistSummary[];
  dailyMixes: DailyMix[];
}

function HorizontalShelf({ children }: { children: React.ReactNode }) {
  return (
    <div className="-mx-3 px-3 sm:mx-0 sm:px-0 flex gap-3.5 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-2 md:grid md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 md:overflow-visible">
      {children}
    </div>
  );
}

export default function HomePage() {
  const { user } = useAuthStore();
  const { playTrack } = usePlayerStore();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['home-feed', user?.id],
    queryFn: () => apiFetch<HomeFeed>('/catalog/home'),
  });

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <AppShell>
      <div className="space-y-8 md:space-y-10 min-w-0">
        {/* Editorial Hero */}
        <section className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-[#A855F7]/20 via-[#171020] to-[#090710] border border-white/[0.08] p-5 sm:p-6 md:p-8 flex flex-col md:flex-row items-start md:items-end justify-between gap-5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#A855F7] mb-1.5 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> Personalized For You
            </p>
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#F7F4FF] leading-tight">
              {greeting}
              {user?.profile?.displayName ? `, ${user.profile.displayName}` : ''}
            </h1>
            <p className="text-xs sm:text-sm text-[#A196B5] mt-1.5 max-w-xl">
              Stream full Creative Commons tracks, explore global artist discographies with official
              previews, and sync your taste across devices.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
            {data?.madeForYou?.[0] && (
              <button
                onClick={() =>
                  playTrack(data.madeForYou[0], data.madeForYou, { type: 'made_for_you' })
                }
                className="flex-1 sm:flex-none px-5 py-3 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-xs sm:text-sm font-semibold transition flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4 fill-current" /> Play My Mix
              </button>
            )}
            <Link
              href="/explore"
              className="px-4 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs sm:text-sm font-medium text-[#F7F4FF] transition flex items-center gap-1.5"
            >
              <Compass className="w-4 h-4 text-[#A855F7]" /> Explore
            </Link>
            <Link
              href="/rooms"
              className="hidden sm:inline-flex px-4 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-sm font-medium text-[#F7F4FF] transition items-center gap-1.5"
            >
              <Radio className="w-4 h-4 text-[#A855F7]" /> Rooms
            </Link>
          </div>
        </section>

        {isLoading && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {Array.from({ length: 10 }).map((_, i) => (
              <div
                key={i}
                className="aspect-square rounded-2xl bg-[#1E162A] animate-pulse border border-white/[0.05]"
              />
            ))}
          </div>
        )}

        {isError && (
          <div className="rounded-2xl bg-[#1E162A] border border-rose-500/20 p-8 text-center">
            <p className="text-sm text-rose-300 mb-3">
              Could not reach TUNIFY API. Make sure the backend server is running.
            </p>
            <button
              onClick={() => refetch()}
              className="px-4 py-2 rounded-xl bg-[#7C3AED] text-[#F7F4FF] text-xs font-semibold"
            >
              Retry
            </button>
          </div>
        )}

        {data && (
          <>
            {/* Daily Mixes */}
            {data.dailyMixes.length > 0 && (
              <section>
                <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF] mb-3.5">Daily Mixes</h2>
                <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                  {data.dailyMixes.map((mix) => (
                    <DailyMixCard key={mix.id} mix={mix} />
                  ))}
                </div>
              </section>
            )}

            {/* Recently Played */}
            {data.recentlyPlayed.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3.5">
                  <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF]">Recently Played</h2>
                  <Link href="/history" className="text-xs text-[#A855F7] hover:underline">
                    History & stats →
                  </Link>
                </div>
                <HorizontalShelf>
                  {data.recentlyPlayed.slice(0, 6).map((track) => (
                    <div key={track.id} className="w-[156px] sm:w-[175px] md:w-auto shrink-0 snap-start">
                      <TrackCard track={track} queue={data.recentlyPlayed} />
                    </div>
                  ))}
                </HorizontalShelf>
              </section>
            )}

            {/* Recently Viewed Albums */}
            {data.recentlyViewedAlbums.length > 0 && (
              <section>
                <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF] mb-3.5">
                  Recently Viewed Albums
                </h2>
                <HorizontalShelf>
                  {data.recentlyViewedAlbums.slice(0, 6).map((album) => (
                    <div key={album.id} className="w-[156px] sm:w-[175px] md:w-auto shrink-0 snap-start">
                      <AlbumCard album={album} />
                    </div>
                  ))}
                </HorizontalShelf>
              </section>
            )}

            {/* Popular International Artists */}
            {data.popularArtists?.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3.5">
                  <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF]">Popular Artists</h2>
                  <Link href="/explore" className="text-xs text-[#A855F7] hover:underline">
                    See all →
                  </Link>
                </div>
                <HorizontalShelf>
                  {data.popularArtists.slice(0, 12).map((artist) => (
                    <div key={artist.id} className="w-[148px] sm:w-[168px] md:w-auto shrink-0 snap-start">
                      <ArtistCard artist={artist} />
                    </div>
                  ))}
                </HorizontalShelf>
              </section>
            )}

            {/* Made For You */}
            {data.madeForYou.length > 0 && (
              <section>
                <div className="mb-3.5">
                  <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF]">Made For You</h2>
                  <p className="text-xs text-[#A196B5]">
                    Hybrid recommendations tailored to your listening DNA
                  </p>
                </div>
                <HorizontalShelf>
                  {data.madeForYou.slice(0, 6).map((track) => (
                    <div key={track.id} className="w-[156px] sm:w-[175px] md:w-auto shrink-0 snap-start">
                      <TrackCard track={track} queue={data.madeForYou} />
                    </div>
                  ))}
                </HorizontalShelf>
              </section>
            )}

            {/* Mood Collections */}
            {data.moodPlaylists?.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3.5">
                  <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF]">Mood Collections</h2>
                  <Link href="/explore" className="text-xs text-[#A855F7] hover:underline">
                    All moods →
                  </Link>
                </div>
                <HorizontalShelf>
                  {data.moodPlaylists.slice(0, 6).map((pl) => (
                    <div key={pl.id} className="w-[156px] sm:w-[175px] md:w-auto shrink-0 snap-start">
                      <PlaylistCard playlist={pl} />
                    </div>
                  ))}
                </HorizontalShelf>
              </section>
            )}

            {/* Trending Now */}
            {data.trendingNow.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3.5">
                  <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF]">Trending Now</h2>
                  <Link href="/explore" className="text-xs text-[#A855F7] hover:underline">
                    Charts →
                  </Link>
                </div>
                <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-1.5 sm:p-2">
                  {data.trendingNow.slice(0, 8).map((track, idx) => (
                    <TrackRow
                      key={track.id}
                      track={track}
                      index={idx}
                      queue={data.trendingNow}
                      context={{ type: 'trending' }}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Popular Albums */}
            {data.popularAlbums.length > 0 && (
              <section>
                <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF] mb-3.5">Popular Albums</h2>
                <HorizontalShelf>
                  {data.popularAlbums.slice(0, 6).map((album) => (
                    <div key={album.id} className="w-[156px] sm:w-[175px] md:w-auto shrink-0 snap-start">
                      <AlbumCard album={album} />
                    </div>
                  ))}
                </HorizontalShelf>
              </section>
            )}

            {/* New Releases */}
            {data.newReleases.length > 0 && (
              <section>
                <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF] mb-3.5">New Releases</h2>
                <HorizontalShelf>
                  {data.newReleases.slice(0, 6).map((album) => (
                    <div key={album.id} className="w-[156px] sm:w-[175px] md:w-auto shrink-0 snap-start">
                      <AlbumCard album={album} />
                    </div>
                  ))}
                </HorizontalShelf>
              </section>
            )}

            {/* Popular Genres */}
            {data.popularGenres.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3.5">
                  <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF]">Genres</h2>
                  <Link href="/explore" className="text-xs text-[#A855F7] hover:underline">
                    Explore all →
                  </Link>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {data.popularGenres.slice(0, 12).map((genre) => (
                    <GenreCard key={genre.id} genre={genre} />
                  ))}
                </div>
              </section>
            )}

            {/* Your Playlists & Editorial */}
            {(data.yourPlaylists.length > 0 || data.editorialPlaylists.length > 0) && (
              <section>
                <div className="flex items-center justify-between mb-3.5">
                  <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF]">
                    {data.yourPlaylists.length > 0 ? 'Your Playlists & Editorial' : 'Editorial Playlists'}
                  </h2>
                  <Link href="/library" className="text-xs text-[#A855F7] hover:underline">
                    Open library →
                  </Link>
                </div>
                <HorizontalShelf>
                  {[...data.yourPlaylists, ...data.editorialPlaylists]
                    .slice(0, 6)
                    .map((pl) => (
                      <div key={pl.id} className="w-[156px] sm:w-[175px] md:w-auto shrink-0 snap-start">
                        <PlaylistCard playlist={pl} />
                      </div>
                    ))}
                </HorizontalShelf>
              </section>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
