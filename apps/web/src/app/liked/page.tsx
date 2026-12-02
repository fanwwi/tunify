'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Heart, Play, Search } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { usePlayerStore } from '@/store/player-store';
import { TrackRow } from '@/components/music/TrackRow';
import type { Track } from '@/types';

export default function LikedSongsPage() {
  const { user } = useAuthStore();
  const { playTrack } = usePlayerStore();
  const [filter, setFilter] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['liked-tracks', user?.id],
    queryFn: () => apiFetch<{ items: Track[]; total: number }>('/library/liked?limit=100'),
    enabled: Boolean(user),
  });

  const tracks = (data?.items ?? []).filter(
    (t) =>
      !filter.trim() ||
      t.title.toLowerCase().includes(filter.toLowerCase()) ||
      t.artist.name.toLowerCase().includes(filter.toLowerCase()),
  );

  return (
    <AppShell>
      {!user ? (
        <div className="rounded-3xl bg-[#171020] border border-white/[0.08] p-12 text-center max-w-lg mx-auto mt-12">
          <Heart className="w-10 h-10 text-[#A855F7] mx-auto mb-3" />
          <h1 className="text-2xl font-bold text-[#F7F4FF]">Liked Songs</h1>
          <p className="text-sm text-[#A196B5] mt-2 mb-6">
            Sign in to view and play your liked songs collection.
          </p>
          <Link
            href="/login"
            className="px-6 py-3 rounded-full bg-[#7C3AED] text-[#F7F4FF] text-sm font-semibold"
          >
            Sign In
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          <section className="rounded-3xl bg-gradient-to-br from-[#A855F7]/25 via-[#171020] to-[#090710] border border-white/[0.08] p-6 md:p-8 flex flex-col sm:flex-row items-start sm:items-end justify-between gap-6">
            <div className="flex items-center gap-5">
              <div className="w-20 h-20 md:w-24 md:h-24 rounded-2xl bg-gradient-to-br from-[#A855F7] to-[#6D28D9] flex items-center justify-center shadow-2xl">
                <Heart className="w-10 h-10 text-[#090710] fill-current" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#A855F7]">
                  Collection
                </p>
                <h1 className="text-3xl md:text-4xl font-bold text-[#F7F4FF]">Liked Songs</h1>
                <p className="text-sm text-[#A196B5] mt-1">{data?.total ?? 0} tracks saved</p>
              </div>
            </div>

            {tracks[0] && (
              <button
                onClick={() => playTrack(tracks[0], tracks, { type: 'liked' })}
                className="px-6 py-3 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-sm font-semibold transition flex items-center gap-2"
              >
                <Play className="w-4 h-4 fill-current" /> Play All
              </button>
            )}
          </section>

          <div className="relative max-w-sm">
            <Search className="w-4 h-4 text-[#A196B5] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter liked songs..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#171020] border border-white/10 text-xs text-white focus:outline-none focus:border-[#A855F7]"
            />
          </div>

          <section className="rounded-2xl bg-[#171020] border border-white/[0.06] p-2">
            {isLoading ? (
              <p className="p-8 text-center text-sm text-[#A196B5]">Loading liked songs...</p>
            ) : tracks.length === 0 ? (
              <p className="p-10 text-center text-sm text-[#A196B5]">
                No liked tracks yet. Tap the heart icon on any song to save it here.
              </p>
            ) : (
              tracks.map((track, idx) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  index={idx}
                  queue={tracks}
                  context={{ type: 'liked' }}
                />
              ))
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}
