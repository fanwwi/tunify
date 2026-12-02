'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Play, CheckCircle2, Disc3, ShieldCheck } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { apiFetch } from '@/lib/api';
import { usePlayerStore } from '@/store/player-store';
import { TrackRow } from '@/components/music/TrackRow';
import type { Genre, Track } from '@/types';

interface FullSongsResponse {
  items: Track[];
  total: number;
  page: number;
  limit: number;
  breakdown: {
    fullTrackCount: number;
    previewOnlyCount: number;
    videoCount: number;
    lyricsCount: number;
  };
  genres: Genre[];
}

export default function FullSongsPage() {
  const { playTrack } = usePlayerStore();
  const [genre, setGenre] = useState('');
  const [sort, setSort] = useState('popular');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['full-songs', genre, sort, page],
    queryFn: () => {
      const p = new URLSearchParams({ sort, page: String(page), limit: '30' });
      if (genre) p.set('genre', genre);
      return apiFetch<FullSongsResponse>(`/catalog/full-songs?${p.toString()}`);
    },
  });

  const tracks = data?.items ?? [];

  return (
    <AppShell>
      <div className="space-y-7 min-w-0">
        {/* Hero */}
        <section className="rounded-3xl bg-gradient-to-br from-emerald-500/20 via-[#171020] to-[#090710] border border-emerald-500/25 p-5 sm:p-8 flex flex-col md:flex-row items-start md:items-end justify-between gap-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-300 flex items-center gap-1.5 mb-1.5">
              <CheckCircle2 className="w-4 h-4" /> 100% Complete Beginning-to-End Recordings
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold text-[#F7F4FF]">Full Songs</h1>
            <p className="text-xs sm:text-sm text-[#A196B5] mt-1.5 max-w-2xl">
              Every track in this catalog is a verified, authorized full-length song (no 30-second
              previews) streamed from Audius artist-authorized networks and curated Creative
              Commons &amp; Public Domain archives.
            </p>
          </div>
          {tracks[0] && (
            <button
              onClick={() => playTrack(tracks[0], tracks, { type: 'full_songs' })}
              className="px-6 py-3 rounded-full bg-emerald-400 hover:bg-emerald-300 text-[#090710] text-sm font-semibold transition flex items-center gap-2 shrink-0"
            >
              <Play className="w-4 h-4 fill-current" /> Play Full Songs
            </button>
          )}
        </section>

        {/* Honest Catalog Breakdown */}
        {data?.breakdown && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-[#171020] border border-emerald-500/25 p-4">
              <p className="text-xs text-emerald-300 font-medium">FULL_TRACK Songs</p>
              <p className="text-2xl font-bold text-[#F7F4FF] mt-0.5">
                {data.breakdown.fullTrackCount}
              </p>
              <p className="text-[11px] text-[#A196B5]">Complete authorized audio</p>
            </div>
            <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-4">
              <p className="text-xs text-[#D8B4FE] font-medium">PREVIEW_ONLY Catalog</p>
              <p className="text-2xl font-bold text-[#F7F4FF] mt-0.5">
                {data.breakdown.previewOnlyCount}
              </p>
              <p className="text-[11px] text-[#A196B5]">Commercial 30s previews (excluded here)</p>
            </div>
            <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-4">
              <p className="text-xs text-rose-300 font-medium">Official Music Videos</p>
              <p className="text-2xl font-bold text-[#F7F4FF] mt-0.5">
                {data.breakdown.videoCount}
              </p>
              <p className="text-[11px] text-[#A196B5]">YouTube official embeds</p>
            </div>
            <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-4">
              <p className="text-xs text-[#A855F7] font-medium">Synced Lyrics Tracks</p>
              <p className="text-2xl font-bold text-[#F7F4FF] mt-0.5">
                {data.breakdown.lyricsCount}
              </p>
              <p className="text-[11px] text-[#A196B5]">Timestamped LRC lyrics</p>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => {
                setGenre('');
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition ${
                genre === ''
                  ? 'bg-emerald-400 text-[#090710]'
                  : 'bg-[#1E162A] text-[#A196B5] hover:text-white'
              }`}
            >
              All Genres
            </button>
            {data?.genres.slice(0, 12).map((g) => (
              <button
                key={g.id}
                onClick={() => {
                  setGenre(g.slug);
                  setPage(1);
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition ${
                  genre === g.slug
                    ? 'bg-emerald-400 text-[#090710]'
                    : 'bg-[#1E162A] text-[#A196B5] hover:text-white'
                }`}
              >
                {g.name}
              </button>
            ))}
          </div>

          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
            className="px-3.5 py-2 rounded-xl bg-[#171020] border border-white/10 text-xs text-white"
          >
            <option value="popular">Most Popular</option>
            <option value="newest">Newest</option>
            <option value="title">A–Z</option>
          </select>
        </div>

        {/* Tracklist */}
        <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-1.5 sm:p-2">
          {isLoading ? (
            <div className="py-16 text-center text-sm text-[#A196B5] flex flex-col items-center gap-2">
              <Disc3 className="w-6 h-6 text-emerald-400 animate-spin" />
              Loading verified full-length songs...
            </div>
          ) : tracks.length === 0 ? (
            <p className="py-12 text-center text-sm text-[#A196B5]">
              No full-length songs in this genre yet.
            </p>
          ) : (
            tracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                index={(page - 1) * 30 + idx}
                queue={tracks}
                context={{ type: 'full_songs' }}
              />
            ))
          )}
        </div>

        {/* Pagination */}
        {data && data.total > 30 && (
          <div className="flex items-center justify-center gap-3">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-4 py-2 rounded-xl bg-[#1E162A] text-xs font-medium disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-xs text-[#A196B5]">
              Page {page} of {Math.ceil(data.total / 30)} ({data.total} full songs)
            </span>
            <button
              disabled={page * 30 >= data.total}
              onClick={() => setPage((p) => p + 1)}
              className="px-4 py-2 rounded-xl bg-[#1E162A] text-xs font-medium disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}

        <div className="rounded-2xl bg-[#171020]/70 border border-white/[0.06] p-4 text-xs text-[#A196B5] flex items-start gap-3">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <p>
            Commercial major-label artists (e.g., Drake, The Weeknd, Chase Atlantic) are listed in
            Explore &amp; Search with verified metadata, official 30-second previews, and external
            streaming links—never mislabeled as full songs.
          </p>
        </div>
      </div>
    </AppShell>
  );
}
