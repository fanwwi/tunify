'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Heart, Play, Sparkles } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { SongRow } from '@/components/music/SongRow';
import { usePlayerStore } from '@/store/player-store';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api';
import type { YouTubeSong } from '@/types';

export default function LikedSongsPage() {
  const { playSong, startSmartShuffle } = usePlayerStore();
  const { toast } = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ['liked-songs-page'],
    queryFn: () => apiFetch<{ items: YouTubeSong[]; total: number }>('/library/liked?limit=100'),
  });

  const handleFavoritesMix = async () => {
    const res = await startSmartShuffle('favorites_mix');
    if (!res.ok && res.warning) toast(res.warning, 'info');
    else toast('Playing Favorites Mix Smart Shuffle!', 'success');
  };

  return (
    <AppShell>
      <RequireAuth>
        <div className="space-y-6">
          <div className="rounded-3xl bg-gradient-to-br from-[#7C3AED]/35 via-[#171020] to-[#090710] border border-[#A855F7]/30 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-[#7C3AED] to-[#A855F7] flex items-center justify-center shadow-xl shadow-violet-600/40 shrink-0">
                <Heart className="w-8 h-8 sm:w-10 sm:h-10 text-white fill-current" />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[#D8B4FE]">
                  Personal Favorites
                </p>
                <h1 className="text-2xl sm:text-4xl font-black text-[#F7F4FF]">Favorite Songs</h1>
                <p className="text-xs text-[#A196B5] mt-1">{data?.total ?? 0} saved tracks</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {data?.items && data.items.length > 0 && (
                <button
                  onClick={() => playSong(data.items[0], data.items, { type: 'favorites' })}
                  className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-xs font-bold text-white inline-flex items-center gap-2 transition"
                >
                  <Play className="w-4 h-4 fill-current" /> Play All
                </button>
              )}
              <button
                onClick={handleFavoritesMix}
                className="px-5 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/15 border border-white/10 text-xs font-bold text-[#D8B4FE] inline-flex items-center gap-2 transition"
              >
                <Sparkles className="w-4 h-4 text-[#A855F7]" /> Favorites Mix
              </button>
            </div>
          </div>

          <div className="rounded-3xl bg-[#171020] border border-white/[0.07] p-4">
            {isLoading ? (
              <p className="text-xs text-[#A196B5] py-10 text-center">Loading Favorite Songs...</p>
            ) : data?.items?.length ? (
              <div className="space-y-1">
                {data.items.map((song, idx) => (
                  <SongRow
                    key={song.videoId}
                    song={song}
                    index={idx}
                    queue={data.items}
                    contextType="favorites"
                  />
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#A196B5] py-12 text-center">
                You haven&apos;t saved any Favorite Songs yet. Explore global &amp; regional music
                and click the heart button on tracks you love.
              </p>
            )}
          </div>
        </div>
      </RequireAuth>
    </AppShell>
  );
}
