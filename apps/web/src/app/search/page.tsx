'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search as SearchIcon, X, Loader2, ExternalLink } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { SongRow } from '@/components/music/SongRow';
import { SongCard } from '@/components/music/SongCard';
import { ApiSetupNotice } from '@/components/music/ApiSetupNotice';
import { EmptyState, ErrorState } from '@/components/ui/StateViews';
import { useAuthStore } from '@/store/auth-store';
import { useLocaleStore } from '@/store/locale-store';
import { useToast } from '@/components/providers/ToastProvider';
import { getFriendlyMessage, UI_LABELS } from '@/lib/error-handler';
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
  { code: 'KG', label: 'Kyrgyzstan' },
  { code: 'KZ', label: 'Kazakhstan' },
  { code: 'UZ', label: 'Uzbekistan' },
  { code: 'RU', label: 'Russia' },
  { code: 'US', label: 'USA' },
  { code: 'GB', label: 'UK' },
  { code: 'KR', label: 'South Korea' },
  { code: 'JP', label: 'Japan' },
  { code: 'TR', label: 'Turkey' },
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

function normalizeSearchInput(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

export default function SearchPage() {
  const { user } = useAuthStore();
  const locale = useLocaleStore((s) => s.locale);
  const labels = UI_LABELS[locale] || UI_LABELS.ru;
  const { notifyError } = useToast();
  const queryClient = useQueryClient();

  const [input, setInput] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [validationHint, setValidationHint] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'all' | 'songs' | 'artists' | 'albums' | 'videos' | 'genres'>('all');
  const [region, setRegion] = useState('');
  const [language, setLanguage] = useState('');
  const [contentType, setContentType] = useState<'' | VideoContentType>('');
  const [pageToken, setPageToken] = useState<string | undefined>(undefined);
  const [showLocalSuggestions, setShowLocalSuggestions] = useState(false);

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

  const localSuggestions = useMemo(() => {
    const q = normalizeSearchInput(input).toLowerCase();
    if (!q) return [];
    const pool = [
      ...(recentSearches?.items?.map((i) => i.query) || []),
      ...(popularSearches?.items || []),
    ];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of pool) {
      const key = item.toLowerCase();
      if (!seen.has(key) && key.includes(q) && key !== q) {
        seen.add(key);
        out.push(item);
        if (out.length >= 6) break;
      }
    }
    return out;
  }, [input, recentSearches, popularSearches]);

  const qs = new URLSearchParams();
  if (submittedQuery) qs.set('q', submittedQuery);
  qs.set('type', activeTab);
  if (region) qs.set('region', region);
  if (language) qs.set('language', language);
  if (contentType) qs.set('contentType', contentType);
  if (pageToken) qs.set('pageToken', pageToken);

  const { data, isFetching, isError, error, refetch } = useQuery({
    queryKey: [
      'global-search',
      submittedQuery.toLowerCase(),
      activeTab,
      region,
      language,
      contentType,
      pageToken,
    ],
    queryFn: ({ signal }) =>
      apiFetch<{
        query: string;
        songs: YouTubeSong[];
        artists: YouTubeArtistSummary[];
        albums: YouTubeAlbumSummary[];
        musicVideos: YouTubeSong[];
        genres: DiscoveryCategory[];
        relatedResults: YouTubeSong[];
        pagination: { nextPageToken: string | null; prevPageToken: string | null; totalResults: number };
        cached?: boolean;
        staleFallback?: boolean;
        apiConfigured: boolean;
        quotaExceeded: boolean;
        errorCode?: string | null;
        warning?: string;
      }>(`/search?${qs.toString()}`, { signal }),
    enabled: submittedQuery.length >= 2,
    staleTime: 30 * 60 * 1000,
    retry: false,
  });

  useEffect(() => {
    if (data?.query && user) {
      queryClient.invalidateQueries({ queryKey: ['search-recent', user.id] });
    }
  }, [data?.query, user, queryClient]);

  const executeSearch = (rawQuery: string) => {
    if (isFetching) return;

    const normalized = normalizeSearchInput(rawQuery);
    if (normalized.length < 2) {
      setValidationHint(labels.minCharsHint);
      return;
    }

    setValidationHint(null);
    setShowLocalSuggestions(false);
    setInput(normalized);

    if (normalized.toLowerCase() === submittedQuery.toLowerCase() && data && !isError) {
      return;
    }

    setPageToken(undefined);
    setSubmittedQuery(normalized);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSearch(input);
  };

  const handleClearInput = () => {
    setInput('');
    setSubmittedQuery('');
    setPageToken(undefined);
    setValidationHint(null);
    setShowLocalSuggestions(false);
  };

  const handleClearRecent = async () => {
    try {
      await apiFetch('/search/recent', { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['search-recent'] });
    } catch (err) {
      notifyError(err, 'search');
    }
  };

  const hasAnyResults = Boolean(
    data &&
      ((data.songs && data.songs.length > 0) ||
        (data.artists && data.artists.length > 0) ||
        (data.albums && data.albums.length > 0) ||
        (data.musicVideos && data.musicVideos.length > 0) ||
        (data.genres && data.genres.length > 0)),
  );

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F7F4FF] tracking-tight">Search</h1>
          <p className="text-xs text-[#A196B5] mt-1">{labels.pressEnterHint}</p>
        </div>

        {/* Manual Submit-Only Search Form (adapts cleanly down to 300px) */}
        <form onSubmit={handleFormSubmit} className="relative space-y-2">
          <div className="flex flex-col min-[380px]:flex-row min-[380px]:items-center gap-2 p-2 min-[380px]:px-4 min-[380px]:py-2 rounded-2xl bg-white/[0.04] focus-within:bg-white/[0.06] focus-within:ring-1 focus-within:ring-[#A855F7]/50 focus-within:shadow-[0_0_32px_-12px_rgba(168,85,247,0.65)] transition">
            <div className="flex items-center gap-2 flex-1 min-w-0 px-1.5 min-[380px]:px-0">
              <SearchIcon className="w-4 h-4 text-[#A855F7] shrink-0" />
              <input
                type="text"
                value={input}
                onFocus={() => setShowLocalSuggestions(true)}
                onBlur={() => setTimeout(() => setShowLocalSuggestions(false), 180)}
                onChange={(e) => {
                  setInput(e.target.value);
                  if (validationHint) setValidationHint(null);
                }}
                placeholder={labels.searchPlaceholder}
                className="flex-1 bg-transparent py-1.5 text-sm text-[#F7F4FF] placeholder:text-[#A196B5]/60 focus:outline-none min-w-0"
                aria-label={labels.searchButton}
              />
              {input && (
                <button
                  type="button"
                  onClick={handleClearInput}
                  aria-label="Clear search"
                  className="p-1.5 rounded-full text-[#A196B5] hover:text-white hover:bg-white/[0.06] inline-flex items-center justify-center shrink-0 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={isFetching || normalizeSearchInput(input).length < 2}
              className="w-full min-[380px]:w-auto justify-center inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#7C3AED] hover:bg-[#A855F7] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold leading-none text-[#F7F4FF] transition shrink-0 tunify-btn-glow"
            >
              {isFetching ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>{labels.searching}</span>
                </>
              ) : (
                <>
                  <SearchIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{labels.searchButton}</span>
                </>
              )}
            </button>
          </div>

          {validationHint && (
            <p className="text-xs text-amber-300 px-1">{validationHint}</p>
          )}

          {showLocalSuggestions && localSuggestions.length > 0 && (
            <div className="absolute left-0 right-0 mt-1 z-30 rounded-2xl bg-[#160F22]/95 backdrop-blur-2xl shadow-2xl p-2 space-y-0.5">
              {localSuggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onMouseDown={() => executeSearch(s)}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-[#F7F4FF] hover:bg-white/[0.06] text-left leading-none transition"
                >
                  <SearchIcon className="w-3.5 h-3.5 text-[#A855F7] shrink-0" />
                  <span className="leading-normal">{s}</span>
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Minimal Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={region}
            onChange={(e) => {
              setRegion(e.target.value);
              setPageToken(undefined);
            }}
            className="rounded-full bg-white/[0.04] hover:bg-white/[0.07] px-3.5 py-1.5 text-xs text-[#F7F4FF] focus:outline-none cursor-pointer transition"
          >
            {REGIONS.map((r) => (
              <option key={r.code} value={r.code} className="bg-[#171020]">
                {r.label}
              </option>
            ))}
          </select>
          <select
            value={language}
            onChange={(e) => {
              setLanguage(e.target.value);
              setPageToken(undefined);
            }}
            className="rounded-full bg-white/[0.04] hover:bg-white/[0.07] px-3.5 py-1.5 text-xs text-[#F7F4FF] focus:outline-none cursor-pointer transition"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code} className="bg-[#171020]">
                {l.label}
              </option>
            ))}
          </select>
          <select
            value={contentType}
            onChange={(e) => {
              setContentType(e.target.value as '' | VideoContentType);
              setPageToken(undefined);
            }}
            className="rounded-full bg-white/[0.04] hover:bg-white/[0.07] px-3.5 py-1.5 text-xs text-[#F7F4FF] focus:outline-none cursor-pointer transition"
          >
            {CONTENT_FILTERS.map((f) => (
              <option key={f.value} value={f.value} className="bg-[#171020]">
                {f.label}
              </option>
            ))}
          </select>
        </div>

        <ApiSetupNotice
          apiConfigured={data?.apiConfigured}
          quotaExceeded={data?.quotaExceeded}
          errorCode={data?.errorCode}
          staleFallback={data?.staleFallback}
        />

        {/* Idle State */}
        {submittedQuery.length < 2 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {recentSearches?.items && recentSearches.items.length > 0 && (
              <div className="rounded-2xl bg-white/[0.025] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#F7F4FF]">Recent Searches</h2>
                  <button
                    type="button"
                    onClick={handleClearRecent}
                    className="text-xs text-[#A196B5] hover:text-rose-400 transition"
                  >
                    Clear
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recentSearches.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => executeSearch(item.query)}
                      className="px-3.5 py-1.5 rounded-full bg-white/[0.05] hover:bg-[#7C3AED]/30 text-xs text-[#F7F4FF] transition"
                    >
                      {item.query}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-2xl bg-white/[0.025] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#F7F4FF]">Popular Searches</h2>
              <div className="flex flex-wrap gap-2">
                {(popularSearches?.items || []).map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => executeSearch(term)}
                    className="px-3.5 py-1.5 rounded-full bg-[#7C3AED]/15 hover:bg-[#7C3AED]/35 text-xs text-[#D8B4FE] transition"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : isError ? (
          <ErrorState
            error={error}
            context="search"
            onRetry={() => refetch()}
            isRetrying={isFetching}
          />
        ) : isFetching && !data ? (
          <div className="rounded-2xl bg-white/[0.025] p-10 flex items-center justify-center gap-2.5 text-sm text-[#D8B4FE] leading-none">
            <Loader2 className="w-4 h-4 animate-spin text-[#A855F7] shrink-0" />
            <span>{labels.searching}</span>
          </div>
        ) : !hasAnyResults && !isFetching ? (
          <EmptyState
            title={getFriendlyMessage('not_found', locale)}
            description={labels.pressEnterHint}
          />
        ) : (
          <div className="space-y-6">
            {/* Result Tabs */}
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'all', label: 'All' },
                { id: 'songs', label: `Songs (${data?.songs?.length || 0})` },
                { id: 'artists', label: `Artists (${data?.artists?.length || 0})` },
                { id: 'albums', label: `Albums (${data?.albums?.length || 0})` },
                { id: 'videos', label: `Music Videos (${data?.musicVideos?.length || 0})` },
                { id: 'genres', label: `Genres (${data?.genres?.length || 0})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(t.id as typeof activeTab);
                    setPageToken(undefined);
                  }}
                  className={`px-4 py-1.5 rounded-full text-xs font-medium leading-none transition ${
                    activeTab === t.id
                      ? 'bg-[#7C3AED] text-white shadow-[0_0_20px_-4px_rgba(168,85,247,0.8)]'
                      : 'bg-white/[0.045] text-[#A196B5] hover:text-white hover:bg-white/[0.08]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Songs */}
            {(activeTab === 'all' || activeTab === 'songs') && data?.songs && data.songs.length > 0 && (
              <section className="rounded-3xl bg-white/[0.025] p-3 sm:p-4 space-y-1">
                <h2 className="text-sm font-semibold text-[#F7F4FF] px-3 pb-2">Songs</h2>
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
                  <h2 className="text-sm font-semibold text-[#F7F4FF]">Artists</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                    {data.artists.map((artist) => (
                      <Link
                        key={artist.channelId}
                        href={`/channel/${artist.channelId}?name=${encodeURIComponent(artist.name)}`}
                        className="rounded-2xl bg-white/[0.025] hover:bg-white/[0.06] p-4 text-center transition"
                      >
                        <img
                          src={artist.thumbnailUrl || ''}
                          alt={artist.name}
                          className="w-16 h-16 rounded-full object-cover mx-auto mb-2.5"
                        />
                        <p className="text-xs font-semibold text-[#F7F4FF] truncate">
                          {artist.name}
                        </p>
                      </Link>
                    ))}
                  </div>
                </section>
              )}

            {/* Albums */}
            {activeTab === 'albums' && (
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-[#F7F4FF]">Albums</h2>
                {data?.albums?.length ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {data.albums.map((alb) => (
                      <a
                        key={alb.albumKey}
                        href={alb.youtubePlaylistUrl || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-2xl bg-white/[0.025] hover:bg-white/[0.06] p-3 space-y-2 transition block"
                      >
                        {alb.thumbnailUrl && (
                          <img
                            src={alb.thumbnailUrl}
                            alt={alb.title}
                            className="w-full aspect-video rounded-xl object-cover"
                          />
                        )}
                        <p className="text-xs font-semibold text-[#F7F4FF] truncate">{alb.title}</p>
                        <p className="text-[11px] text-[#A196B5] flex items-center justify-between gap-2">
                          <span className="truncate">{alb.artistName}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </p>
                      </a>
                    ))}
                  </div>
                ) : (
                  <EmptyState title={getFriendlyMessage('not_found', locale)} />
                )}
              </section>
            )}

            {/* Music Videos */}
            {activeTab === 'videos' && data?.musicVideos && (
              data.musicVideos.length > 0 ? (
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
              ) : (
                <EmptyState title={getFriendlyMessage('not_found', locale)} />
              )
            )}

            {/* Matching Genres */}
            {(activeTab === 'all' || activeTab === 'genres') &&
              data?.genres &&
              data.genres.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-sm font-semibold text-[#F7F4FF]">Genres &amp; Regions</h2>
                  <div className="flex flex-wrap gap-2">
                    {data.genres.map((cat) => (
                      <Link
                        key={cat.slug}
                        href={`/explore?category=${cat.slug}`}
                        className="px-4 py-2 rounded-full bg-white/[0.045] hover:bg-[#7C3AED] text-xs font-medium text-[#D8B4FE] hover:text-white transition"
                      >
                        {cat.title} · {cat.groupTitle}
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
                    type="button"
                    disabled={isFetching}
                    onClick={() => setPageToken(data.pagination.prevPageToken || undefined)}
                    className="px-5 py-2 rounded-full bg-white/[0.06] text-xs font-medium text-white hover:bg-white/[0.11] disabled:opacity-50"
                  >
                    Previous
                  </button>
                )}
                {data.pagination.nextPageToken && (
                  <button
                    type="button"
                    disabled={isFetching}
                    onClick={() => setPageToken(data.pagination.nextPageToken || undefined)}
                    className="px-5 py-2 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-xs font-semibold text-white tunify-btn-glow disabled:opacity-50"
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
