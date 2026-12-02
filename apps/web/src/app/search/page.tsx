'use client';

import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search as SearchIcon, X, Clock, TrendingUp, SlidersHorizontal } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { TrackRow } from '@/components/music/TrackRow';
import { ArtistCard, AlbumCard, PlaylistCard, GenreCard } from '@/components/music/MediaCards';
import type { AlbumSummary, ArtistSummary, Genre, PlaylistSummary, Track } from '@/types';

interface SearchResponse {
  query: string;
  page: number;
  limit: number;
  totalResults: number;
  tracks: { items: Track[]; total: number };
  artists: { items: ArtistSummary[]; total: number };
  albums: { items: AlbumSummary[]; total: number };
  playlists: { items: PlaylistSummary[]; total: number };
  genres: { items: Genre[]; total: number };
}

export default function SearchPage() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();

  const [input, setInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [type, setType] = useState<'all' | 'tracks' | 'artists' | 'albums' | 'playlists' | 'genres'>('all');
  const [sort, setSort] = useState<'relevance' | 'plays' | 'newest' | 'duration'>('relevance');
  const [genre, setGenre] = useState('');
  const [page, setPage] = useState(1);
  const [showSuggestions, setShowSuggestions] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(input.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [input]);

  const { data: genresList } = useQuery({
    queryKey: ['genres-list'],
    queryFn: () => apiFetch<Genre[]>('/catalog/genres'),
  });

  const { data: trending } = useQuery({
    queryKey: ['search-trending'],
    queryFn: () => apiFetch<Array<{ query: string; count: number }>>('/search/trending'),
  });

  const { data: history } = useQuery({
    queryKey: ['search-history', user?.id],
    queryFn: () => apiFetch<Array<{ id: string; query: string }>>('/search/history'),
    enabled: Boolean(user),
  });

  const { data: suggestionsData } = useQuery({
    queryKey: ['search-suggestions', input],
    queryFn: () =>
      apiFetch<{
        suggestions: Array<{ type: string; id: string; label: string; subtitle: string }>;
      }>(`/search/suggestions?q=${encodeURIComponent(input.trim())}`),
    enabled: input.trim().length >= 2 && showSuggestions,
  });

  const { data: results, isFetching } = useQuery({
    queryKey: ['search', debouncedQuery, type, sort, genre, page],
    queryFn: () => {
      const params = new URLSearchParams({
        q: debouncedQuery,
        type,
        sort,
        page: String(page),
        limit: '20',
      });
      if (genre) params.set('genre', genre);
      return apiFetch<SearchResponse>(`/search?${params.toString()}`);
    },
    enabled: debouncedQuery.length > 0,
  });

  const handleClearHistory = async () => {
    await apiFetch('/search/history', { method: 'DELETE' }).catch(() => {});
    queryClient.invalidateQueries({ queryKey: ['search-history'] });
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-[#F7F4FF] mb-4">Search</h1>

          {/* Search Input + Suggestions */}
          <div className="relative max-w-2xl">
            <SearchIcon className="w-5 h-5 text-[#A855F7] absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              value={input}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Search songs, artists, albums, playlists, or genres..."
              className="w-full pl-12 pr-11 py-3.5 rounded-2xl bg-[#171020] border border-white/10 focus:border-[#A855F7] text-sm text-[#F7F4FF] placeholder-[#A196B5] focus:outline-none transition"
            />
            {input && (
              <button
                onClick={() => {
                  setInput('');
                  setDebouncedQuery('');
                }}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-[#A196B5] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            {showSuggestions && suggestionsData?.suggestions?.length ? (
              <div className="absolute top-full left-0 right-0 mt-2 z-30 rounded-2xl bg-[#1E162A] border border-white/10 shadow-2xl overflow-hidden">
                {suggestionsData.suggestions.map((s) => (
                  <button
                    key={`${s.type}-${s.id}`}
                    onMouseDown={() => {
                      setInput(s.label);
                      setDebouncedQuery(s.label);
                      setShowSuggestions(false);
                    }}
                    className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-white/[0.06] text-left text-sm transition"
                  >
                    <span className="text-[#F7F4FF] truncate">{s.label}</span>
                    <span className="text-[11px] text-[#A196B5] uppercase ml-3">{s.subtitle}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {/* Filters & Sorting */}
          <div className="flex flex-wrap items-center gap-2 mt-4">
            {(['all', 'tracks', 'artists', 'albums', 'playlists', 'genres'] as const).map((t) => (
              <button
                key={t}
                onClick={() => {
                  setType(t);
                  setPage(1);
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium capitalize transition ${
                  type === t
                    ? 'bg-[#7C3AED] text-[#F7F4FF]'
                    : 'bg-[#1E162A] text-[#A196B5] hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}

            <div className="flex items-center gap-2 ml-auto">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#A196B5]" />
              <select
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-[#171020] border border-white/10 text-xs text-[#F7F4FF] focus:outline-none"
              >
                <option value="">All Genres</option>
                {genresList?.map((g) => (
                  <option key={g.id} value={g.slug}>
                    {g.name}
                  </option>
                ))}
              </select>

              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as typeof sort)}
                className="px-3 py-1.5 rounded-xl bg-[#171020] border border-white/10 text-xs text-[#F7F4FF] focus:outline-none"
              >
                <option value="relevance">Sort: Relevance</option>
                <option value="plays">Sort: Most Played</option>
                <option value="newest">Sort: Newest</option>
                <option value="duration">Sort: Shortest</option>
              </select>
            </div>
          </div>
        </div>

        {/* Empty Query: Trending & Search History */}
        {!debouncedQuery ? (
          <div className="space-y-8 pt-2">
            {history && history.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold text-[#F7F4FF] flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#A855F7]" /> Recent Searches
                  </h2>
                  <button
                    onClick={handleClearHistory}
                    className="text-xs text-[#A196B5] hover:text-rose-400 transition"
                  >
                    Clear history
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {history.map((h) => (
                    <button
                      key={h.id}
                      onClick={() => {
                        setInput(h.query);
                        setDebouncedQuery(h.query);
                      }}
                      className="px-3.5 py-1.5 rounded-full bg-[#1E162A] hover:bg-white/10 text-xs text-[#F7F4FF] border border-white/[0.06] transition"
                    >
                      {h.query}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {trending && trending.length > 0 && (
              <section>
                <h2 className="text-sm font-semibold text-[#F7F4FF] flex items-center gap-2 mb-3">
                  <TrendingUp className="w-4 h-4 text-[#A855F7]" /> Trending Searches
                </h2>
                <div className="flex flex-wrap gap-2">
                  {trending.map((t) => (
                    <button
                      key={t.query}
                      onClick={() => {
                        setInput(t.query);
                        setDebouncedQuery(t.query);
                      }}
                      className="px-4 py-2 rounded-full bg-[#171020] hover:bg-[#7C3AED]/20 hover:text-[#A855F7] text-xs font-medium text-[#F7F4FF] border border-white/[0.07] transition"
                    >
                      {t.query}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {genresList && genresList.length > 0 && (
              <section>
                <h2 className="text-lg font-bold text-[#F7F4FF] mb-3">Browse All Genres</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {genresList.map((g) => (
                    <GenreCard key={g.id} genre={g} />
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : isFetching && !results ? (
          <div className="py-16 text-center text-sm text-[#A196B5]">
            Searching TUNIFY catalog...
          </div>
        ) : results && results.totalResults === 0 ? (
          <div className="rounded-2xl bg-[#171020] border border-white/[0.06] py-16 px-6 text-center">
            <p className="text-lg font-semibold text-[#F7F4FF]">
              No matches for &ldquo;{debouncedQuery}&rdquo;
            </p>
            <p className="text-sm text-[#A196B5] mt-1">
              Try a different keyword, artist name, or clear your genre filter.
            </p>
          </div>
        ) : results ? (
          <div className="space-y-8">
            {results.tracks.items.length > 0 && (
              <section>
                <h2 className="text-lg font-bold text-[#F7F4FF] mb-3">
                  Songs ({results.tracks.total})
                </h2>
                <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-2">
                  {results.tracks.items.map((track, idx) => (
                    <TrackRow
                      key={track.id}
                      track={track}
                      index={(page - 1) * 20 + idx}
                      queue={results.tracks.items}
                      context={{ type: 'search' }}
                    />
                  ))}
                </div>
                {type === 'tracks' && results.tracks.total > 20 && (
                  <div className="flex items-center justify-center gap-3 mt-4">
                    <button
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                      className="px-4 py-2 rounded-xl bg-[#1E162A] text-xs disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <span className="text-xs text-[#A196B5]">Page {page}</span>
                    <button
                      disabled={page * 20 >= results.tracks.total}
                      onClick={() => setPage((p) => p + 1)}
                      className="px-4 py-2 rounded-xl bg-[#1E162A] text-xs disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                )}
              </section>
            )}

            {results.artists.items.length > 0 && (
              <section>
                <h2 className="text-lg font-bold text-[#F7F4FF] mb-3">
                  Artists ({results.artists.total})
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                  {results.artists.items.map((a) => (
                    <ArtistCard key={a.id} artist={a} />
                  ))}
                </div>
              </section>
            )}

            {results.albums.items.length > 0 && (
              <section>
                <h2 className="text-lg font-bold text-[#F7F4FF] mb-3">
                  Albums ({results.albums.total})
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                  {results.albums.items.map((al) => (
                    <AlbumCard key={al.id} album={al} />
                  ))}
                </div>
              </section>
            )}

            {results.playlists.items.length > 0 && (
              <section>
                <h2 className="text-lg font-bold text-[#F7F4FF] mb-3">
                  Playlists ({results.playlists.total})
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                  {results.playlists.items.map((pl) => (
                    <PlaylistCard key={pl.id} playlist={pl} />
                  ))}
                </div>
              </section>
            )}

            {results.genres.items.length > 0 && (
              <section>
                <h2 className="text-lg font-bold text-[#F7F4FF] mb-3">Genres</h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {results.genres.items.map((g) => (
                    <GenreCard key={g.id} genre={g} />
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
