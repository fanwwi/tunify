'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Search as SearchIcon,
  X,
  Clock,
  TrendingUp,
  Loader2,
  ExternalLink,
  SlidersHorizontal,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { SongRow } from '@/components/music/SongRow';
import { SongCard } from '@/components/music/SongCard';
import { ApiSetupNotice } from '@/components/music/ApiSetupNotice';
import { useAuthStore } from '@/store/auth-store';
import { apiFetch } from '@/lib/api';
import type {
  DiscoveryCategory,
  VideoContentType,
  YouTubeAlbumSummary,
  YouTubeArtistSummary,
  YouTubeSong,
} from '@/types';

const REGIONS = [
  { code: '', label: 'All Countries' },
  { code: 'KG', label: 'Kyrgyzstan (KG)' },
  { code: 'KZ', label: 'Kazakhstan (KZ)' },
  { code: 'UZ', label: 'Uzbekistan (UZ)' },
  { code: 'RU', label: 'Russia (RU)' },
  { code: 'US', label: 'USA (US)' },
  { code: 'GB', label: 'UK (GB)' },
  { code: 'KR', label: 'South Korea (KR)' },
  { code: 'JP', label: 'Japan (JP)' },
  { code: 'TR', label: 'Turkey (TR)' },
];

const LANGUAGES = [
  { code: '', label: 'All Languages' },
  { code: 'ky', label: 'Kyrgyz' },
  { code: 'kk', label: 'Kazakh' },
  { code: 'ru', label: 'Russian' },
  { code: 'en', label: 'English' },
  { code: 'uz', label: 'Uzbek' },
  { code: 'tr', label: 'Turkish' },
  { code: 'ko', label: 'Korean' },
  { code: 'ja', label: 'Japanese' },
];

const CONTENT_FILTERS: Array<{ value: '' | VideoContentType; label: string }> = [
  { value: '', label: 'All Versions' },
  { value: 'OFFICIAL_MUSIC_VIDEO', label: 'Official MV' },
  { value: 'OFFICIAL_AUDIO', label: 'Official Audio' },
  { value: 'LIVE_PERFORMANCE', label: 'Live Performance' },
  { value: 'LYRIC_VIDEO', label: 'Lyric Video' },
  { value: 'REMIX', label: 'Remix' },
  { value: 'COVER', label: 'Cover' },
];

export default function SearchPage() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();

  const [input, setInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'songs' | 'artists' | 'albums' | 'videos' | 'genres'>('all');
  const [region, setRegion] = useState('');
  const [language, setLanguage] = useState('');
  const [contentType, setContentType] = useState<'' | VideoContentType>('');
  const [pageToken, setPageToken] = useState<string | undefined>(undefined);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // 450ms debounce to protect YouTube Data API quota
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(input.trim());
      setPageToken(undefined);
    }, 450);
    return () => clearTimeout(t);
  }, [input]);

  const { data: suggestions } = useQuery({
    queryKey: ['search-suggestions', input],
    queryFn: () =>
      apiFetch<{ suggestions: string[] }>(
        `/search/suggestions?q=${encodeURIComponent(input.trim())}`,
      ),
    enabled: showSuggestions,
  });

  const { data: recentSearches } = useQuery({
    queryKey: ['search-recent', user?.id],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; query: string }> }>('/search/recent'),
    enabled: Boolean(user),
  });

  const { data: popularSearches } = useQuery({
    queryKey: ['search-popular'],
    queryFn: () => apiFetch<{ items: string[] }>('/search/popular'),
  });

  const qs = new URLSearchParams();
  if (debouncedQuery) qs.set('q', debouncedQuery);
  qs.set('type', activeTab);
  if (region) qs.set('region', region);
  if (language) qs.set('language', language);
  if (contentType) qs.set('contentType', contentType);
  if (pageToken) qs.set('pageToken', pageToken);

  const { data, isFetching } = useQuery({
    queryKey: ['global-search', debouncedQuery, activeTab, region, language, contentType, pageToken],
    queryFn: () =>
      apiFetch<{
        query: string;
        songs: YouTubeSong[];
        artists: YouTubeArtistSummary[];
        albums: YouTubeAlbumSummary[];
        musicVideos: YouTubeSong[];
        genres: DiscoveryCategory[];
        relatedResults: YouTubeSong[];
        pagination: { nextPageToken: string | null; prevPageToken: string | null; totalResults: number };
        apiConfigured: boolean;
        quotaExceeded: boolean;
        warning?: string;
      }>(`/search?${qs.toString()}`),
    enabled: debouncedQuery.length >= 2,
  });

  const handleSelectQuery = (q: string) => {
    setInput(q);
    setDebouncedQuery(q);
    setShowSuggestions(false);
    setPageToken(undefined);
  };

  const handleClearRecent = async () => {
    await apiFetch('/search/recent', { method: 'DELETE' }).catch(() => {});
    queryClient.invalidateQueries({ queryKey: ['search-recent'] });
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#F7F4FF]">Global Music Search</h1>
          <p className="text-xs text-[#A196B5] mt-1">
            Search songs, artists, albums, live performances, remixes, and regional hits via
            YouTube Data API v3.
          </p>
        </div>

        {/* Search Input + Autocomplete */}
        <div className="relative">
          <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#171020] border border-white/10 focus-within:border-[#A855F7] transition">
            <SearchIcon className="w-5 h-5 text-[#A855F7] shrink-0" />
            <input
              type="text"
              value={input}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Search song title, artist, Kyrgyz pop, Kazakh indie, live session, remix..."
              className="flex-1 bg-transparent text-sm text-[#F7F4FF] placeholder:text-[#A196B5]/60 focus:outline-none"
            />
            {isFetching && <Loader2 className="w-4 h-4 animate-spin text-[#A855F7]" />}
            {input && (
              <button
                onClick={() => {
                  setInput('');
                  setDebouncedQuery('');
                }}
                className="text-[#A196B5] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {showSuggestions && suggestions?.suggestions && suggestions.suggestions.length > 0 && (
            <div className="absolute left-0 right-0 mt-2 z-30 rounded-2xl bg-[#171020] border border-white/10 shadow-2xl p-2 space-y-0.5">
              {suggestions.suggestions.map((s) => (
                <button
                  key={s}
                  onMouseDown={() => handleSelectQuery(s)}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-[#F7F4FF] hover:bg-white/[0.06] text-left transition"
                >
                  <SearchIcon className="w-3.5 h-3.5 text-[#A855F7]" />
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Country, Language & Version Filters */}
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs text-[#A196B5] inline-flex items-center gap-1">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#A855F7]" /> Filters:
          </span>
          <select
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            className="rounded-xl bg-[#171020] border border-white/10 px-3 py-1.5 text-xs text-[#F7F4FF]"
          >
            {REGIONS.map((r) => (
              <option key={r.code} value={r.code}>
                {r.label}
              </option>
            ))}
          </select>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="rounded-xl bg-[#171020] border border-white/10 px-3 py-1.5 text-xs text-[#F7F4FF]"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
          <select
            value={contentType}
            onChange={(e) => setContentType(e.target.value as '' | VideoContentType)}
            className="rounded-xl bg-[#171020] border border-white/10 px-3 py-1.5 text-xs text-[#F7F4FF]"
          >
            {CONTENT_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </div>

        <ApiSetupNotice apiConfigured={data?.apiConfigured} warning={data?.warning} />

        {/* Empty State: Recent Searches & Popular Searches */}
        {debouncedQuery.length < 2 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {recentSearches?.items && recentSearches.items.length > 0 && (
              <div className="rounded-2xl bg-[#171020] border border-white/[0.07] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#F7F4FF] flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#A855F7]" /> Recent Searches
                  </h2>
                  <button
                    onClick={handleClearRecent}
                    className="text-[11px] text-[#A196B5] hover:text-rose-400"
                  >
                    Clear
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recentSearches.items.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => handleSelectQuery(item.query)}
                      className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-[#7C3AED]/30 text-xs text-[#F7F4FF] transition"
                    >
                      {item.query}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-2xl bg-[#171020] border border-white/[0.07] p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#F7F4FF] flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#A855F7]" /> Popular Searches
              </h2>
              <div className="flex flex-wrap gap-2">
                {(popularSearches?.items || []).map((term) => (
                  <button
                    key={term}
                    onClick={() => handleSelectQuery(term)}
                    className="px-3 py-1.5 rounded-full bg-[#7C3AED]/15 hover:bg-[#7C3AED]/35 border border-[#7C3AED]/30 text-xs text-[#D8B4FE] transition"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Result Tabs */}
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'all', label: 'All Results' },
                { id: 'songs', label: `Songs (${data?.songs?.length || 0})` },
                { id: 'artists', label: `Artists (${data?.artists?.length || 0})` },
                { id: 'albums', label: 'Albums' },
                { id: 'videos', label: `Music Videos (${data?.musicVideos?.length || 0})` },
                { id: 'genres', label: `Genres (${data?.genres?.length || 0})` },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id as typeof activeTab)}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition ${
                    activeTab === t.id
                      ? 'bg-[#7C3AED] text-white'
                      : 'bg-[#171020] text-[#A196B5] hover:text-white border border-white/[0.06]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Songs */}
            {(activeTab === 'all' || activeTab === 'songs') && data?.songs && data.songs.length > 0 && (
              <section className="rounded-3xl bg-[#171020] border border-white/[0.07] p-4 space-y-1">
                <h2 className="text-sm font-bold text-[#F7F4FF] px-3 pb-2">Songs</h2>
                {data.songs.map((song, idx) => (
                  <SongRow
                    key={song.videoId}
                    song={song}
                    index={idx}
                    queue={data.songs}
                    contextType="search"
                  />
                ))}
              </section>
            )}

            {/* Artists */}
            {(activeTab === 'all' || activeTab === 'artists') &&
              data?.artists &&
              data.artists.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-sm font-bold text-[#F7F4FF]">Artists &amp; Channels</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                    {data.artists.map((artist) => (
                      <Link
                        key={artist.channelId}
                        href={`/channel/${artist.channelId}?name=${encodeURIComponent(artist.name)}`}
                        className="rounded-2xl bg-[#171020] hover:bg-[#1E152B] border border-white/[0.06] p-4 text-center transition"
                      >
                        <img
                          src={artist.thumbnailUrl || ''}
                          alt={artist.name}
                          className="w-16 h-16 rounded-full object-cover mx-auto mb-2 border border-white/10"
                        />
                        <p className="text-xs font-semibold text-[#F7F4FF] truncate">
                          {artist.name}
                        </p>
                        <p className="text-[10px] text-[#A196B5]">Artist Channel</p>
                      </Link>
                    ))}
                  </div>
                </section>
              )}

            {/* Albums */}
            {activeTab === 'albums' && (
              <section className="space-y-3">
                <h2 className="text-sm font-bold text-[#F7F4FF]">Albums &amp; Collections</h2>
                {data?.albums?.length ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {data.albums.map((alb) => (
                      <a
                        key={alb.albumKey}
                        href={alb.youtubePlaylistUrl || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-2xl bg-[#171020] border border-white/[0.07] hover:border-[#7C3AED]/40 p-3 space-y-2 transition block"
                      >
                        {alb.thumbnailUrl && (
                          <img
                            src={alb.thumbnailUrl}
                            alt={alb.title}
                            className="w-full aspect-video rounded-xl object-cover"
                          />
                        )}
                        <p className="text-xs font-bold text-[#F7F4FF] truncate">{alb.title}</p>
                        <p className="text-[11px] text-[#A196B5] flex items-center justify-between">
                          <span className="truncate">{alb.artistName}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </p>
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#A196B5]">No album playlists matched this query.</p>
                )}
              </section>
            )}

            {/* Music Videos */}
            {activeTab === 'videos' && data?.musicVideos && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {data.musicVideos.map((song) => (
                  <SongCard
                    key={song.videoId}
                    song={song}
                    queue={data.musicVideos}
                    contextType="search"
                  />
                ))}
              </div>
            )}

            {/* Matching Genres & Categories */}
            {(activeTab === 'all' || activeTab === 'genres') &&
              data?.genres &&
              data.genres.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-sm font-bold text-[#F7F4FF]">Matching Genres &amp; Regions</h2>
                  <div className="flex flex-wrap gap-2">
                    {data.genres.map((cat) => (
                      <Link
                        key={cat.slug}
                        href={`/explore?category=${cat.slug}`}
                        className="px-4 py-2 rounded-full bg-[#171020] hover:bg-[#7C3AED] border border-white/10 text-xs font-medium text-[#D8B4FE] hover:text-white transition"
                      >
                        {cat.title} • {cat.groupTitle}
                      </Link>
                    ))}
                  </div>
                </section>
              )}

            {/* Pagination */}
            {(data?.pagination?.nextPageToken || data?.pagination?.prevPageToken) && (
              <div className="flex items-center justify-center gap-3 pt-2">
                {data.pagination.prevPageToken && (
                  <button
                    onClick={() => setPageToken(data.pagination.prevPageToken || undefined)}
                    className="px-5 py-2 rounded-full bg-[#171020] border border-white/10 text-xs font-semibold text-white hover:bg-white/10"
                  >
                    Previous
                  </button>
                )}
                {data.pagination.nextPageToken && (
                  <button
                    onClick={() => setPageToken(data.pagination.nextPageToken || undefined)}
                    className="px-5 py-2 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-xs font-semibold text-white"
                  >
                    Next Page
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
