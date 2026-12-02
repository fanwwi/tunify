'use client';

import React, { Suspense, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Compass, Play, Sparkles, Globe2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { apiFetch } from '@/lib/api';
import { usePlayerStore } from '@/store/player-store';
import { GenreCard, AlbumCard, ArtistCard, PlaylistCard } from '@/components/music/MediaCards';
import { TrackRow } from '@/components/music/TrackRow';
import type { AlbumSummary, ArtistSummary, Genre, PlaylistSummary, Track } from '@/types';

interface ExploreFeed {
  genres: Genre[];
  popularArtists: ArtistSummary[];
  topTracks: Track[];
  latestTracks: Track[];
  trendingAlbums: AlbumSummary[];
  newReleases: AlbumSummary[];
  moodPlaylists: PlaylistSummary[];
  editorialPlaylists: PlaylistSummary[];
  featuredPlaylists: PlaylistSummary[];
}

function ExploreContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const activeGenre = searchParams.get('genre') || '';
  const [tab, setTab] = useState<'top' | 'latest'>('top');
  const [availability, setAvailability] = useState<string>('');
  const [country, setCountry] = useState<string>('ALL');
  const { playTrack } = usePlayerStore();

  const { data: trendingByCountry } = useQuery({
    queryKey: ['trending-country', country],
    queryFn: () =>
      apiFetch<{
        country: string;
        tracks: Track[];
        countries: Array<{ code: string; name: string; trackCount: number }>;
      }>(`/catalog/trending?country=${encodeURIComponent(country)}&limit=10`),
  });

  const { data, isLoading } = useQuery({
    queryKey: ['explore', activeGenre, availability],
    queryFn: () => {
      const p = new URLSearchParams();
      if (activeGenre) p.set('genre', activeGenre);
      if (availability) p.set('availability', availability);
      const qs = p.toString();
      return apiFetch<ExploreFeed>(`/catalog/explore${qs ? `?${qs}` : ''}`);
    },
  });

  const selectGenre = (slug: string) => {
    if (slug === activeGenre) {
      router.push('/explore');
    } else {
      router.push(`/explore?genre=${encodeURIComponent(slug)}`);
    }
  };

  const activeTracks = tab === 'top' ? data?.topTracks ?? [] : data?.latestTracks ?? [];

  return (
    <AppShell>
      <div className="space-y-9 min-w-0">
        {/* Header & Availability Filter */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#A855F7] flex items-center gap-1.5 mb-1">
              <Compass className="w-3.5 h-3.5" /> Music Discovery
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#F7F4FF]">
              {activeGenre
                ? `Genre: ${data?.genres.find((g) => g.slug === activeGenre)?.name || activeGenre}`
                : 'Explore TUNIFY'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: '', label: 'All Catalog' },
              { id: 'FULL_TRACK', label: 'Full Songs' },
              { id: 'PREVIEW_ONLY', label: '30s Previews' },
              { id: 'VIDEO', label: 'With Official Video' },
            ].map((opt) => (
              <button
                key={opt.id}
                onClick={() => setAvailability(opt.id)}
                className={`px-3.5 py-2 rounded-full text-xs font-medium transition ${
                  availability === opt.id
                    ? 'bg-[#7C3AED] text-[#F7F4FF]'
                    : 'bg-[#1E162A] text-[#A196B5] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
            {activeGenre && (
              <button
                onClick={() => router.push('/explore')}
                className="px-3.5 py-2 rounded-full bg-white/10 text-xs font-medium text-[#F7F4FF]"
              >
                Clear Genre ×
              </button>
            )}
          </div>
        </div>

        {/* Trending Worldwide & By Country */}
        {trendingByCountry && (
          <section>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
              <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF] flex items-center gap-2">
                <Globe2 className="w-4 h-4 text-[#A855F7]" />
                {country === 'ALL'
                  ? 'Trending Worldwide'
                  : `Trending in ${
                      trendingByCountry.countries.find((c) => c.code === country)?.name || country
                    }`}
              </h2>
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="px-3.5 py-2 rounded-xl bg-[#171020] border border-white/10 text-xs text-[#F7F4FF]"
              >
                <option value="ALL">Worldwide (All Regions)</option>
                {trendingByCountry.countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.trackCount})
                  </option>
                ))}
              </select>
            </div>
            <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-1.5 sm:p-2">
              {trendingByCountry.tracks.slice(0, 8).map((track, idx) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  index={idx}
                  queue={trendingByCountry.tracks}
                  context={{ type: 'trending_country', id: country }}
                />
              ))}
            </div>
          </section>
        )}

        {/* Popular Artists */}
        {data?.popularArtists?.length ? (
          <section>
            <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF] mb-3.5">Popular Artists</h2>
            <div className="-mx-3 px-3 sm:mx-0 sm:px-0 flex gap-3.5 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-2 md:grid md:grid-cols-4 lg:grid-cols-6 md:overflow-visible">
              {data.popularArtists.slice(0, 12).map((artist) => (
                <div key={artist.id} className="w-[144px] sm:w-[164px] md:w-auto shrink-0 snap-start">
                  <ArtistCard artist={artist} />
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* Mood Collections */}
        {data?.moodPlaylists?.length ? (
          <section>
            <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF] mb-3.5 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#A855F7]" /> Mood Collections
            </h2>
            <div className="-mx-3 px-3 sm:mx-0 sm:px-0 flex gap-3.5 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-2 md:grid md:grid-cols-4 lg:grid-cols-5 md:overflow-visible">
              {data.moodPlaylists.map((pl) => (
                <div key={pl.id} className="w-[156px] sm:w-[172px] md:w-auto shrink-0 snap-start">
                  <PlaylistCard playlist={pl} />
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* Genre Collections */}
        <section>
          <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF] mb-3.5">Genre Collections</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {data?.genres.map((g) => (
              <GenreCard
                key={g.id}
                genre={g}
                active={activeGenre === g.slug}
                onClick={() => selectGenre(g.slug)}
              />
            ))}
          </div>
        </section>

        {/* Trending Tracks & Latest Releases */}
        <section>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setTab('top')}
                className={`px-4 py-2 rounded-full text-xs font-semibold transition ${
                  tab === 'top'
                    ? 'bg-[#7C3AED] text-[#F7F4FF]'
                    : 'bg-[#1E162A] text-[#A196B5] hover:text-white'
                }`}
              >
                Trending Tracks
              </button>
              <button
                onClick={() => setTab('latest')}
                className={`px-4 py-2 rounded-full text-xs font-semibold transition ${
                  tab === 'latest'
                    ? 'bg-[#7C3AED] text-[#F7F4FF]'
                    : 'bg-[#1E162A] text-[#A196B5] hover:text-white'
                }`}
              >
                Latest Releases
              </button>
            </div>
            {activeTracks[0] && (
              <button
                onClick={() => playTrack(activeTracks[0], activeTracks, { type: 'explore' })}
                className="px-4 py-2 rounded-full bg-white/10 hover:bg-[#7C3AED] hover:text-[#F7F4FF] text-xs font-semibold transition flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5 fill-current" /> Play All ({activeTracks.length})
              </button>
            )}
          </div>

          <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-1.5 sm:p-2">
            {isLoading ? (
              <div className="p-8 text-center text-sm text-[#A196B5]">Loading catalog...</div>
            ) : activeTracks.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#A196B5]">
                No tracks match the current filter.
              </div>
            ) : (
              activeTracks.map((track, idx) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  index={idx}
                  queue={activeTracks}
                  context={{ type: 'explore' }}
                />
              ))
            )}
          </div>
        </section>

        {/* Trending Albums */}
        {data?.trendingAlbums?.length ? (
          <section>
            <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF] mb-3.5">Trending Albums</h2>
            <div className="-mx-3 px-3 sm:mx-0 sm:px-0 flex gap-3.5 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-2 md:grid md:grid-cols-4 lg:grid-cols-6 md:overflow-visible">
              {data.trendingAlbums.map((album) => (
                <div key={album.id} className="w-[156px] sm:w-[172px] md:w-auto shrink-0 snap-start">
                  <AlbumCard album={album} />
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* New Releases */}
        {data?.newReleases?.length ? (
          <section>
            <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF] mb-3.5">New Releases</h2>
            <div className="-mx-3 px-3 sm:mx-0 sm:px-0 flex gap-3.5 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-2 md:grid md:grid-cols-4 lg:grid-cols-6 md:overflow-visible">
              {data.newReleases.map((album) => (
                <div key={album.id} className="w-[156px] sm:w-[172px] md:w-auto shrink-0 snap-start">
                  <AlbumCard album={album} />
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* Editorial & Featured Playlists */}
        {data?.editorialPlaylists?.length ? (
          <section>
            <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF] mb-3.5">
              Editorial Collections
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {data.editorialPlaylists.map((pl) => (
                <PlaylistCard key={pl.id} playlist={pl} />
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </AppShell>
  );
}

export default function ExplorePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#090710]" />}>
      <ExploreContent />
    </Suspense>
  );
}
