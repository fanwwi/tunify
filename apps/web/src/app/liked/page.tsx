'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Heart, Play, Sparkles } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { SongRow } from '@/components/music/SongRow';
import { ErrorState } from '@/components/ui/StateViews';
import { usePlayerStore } from '@/store/player-store';
import { useLocaleStore } from '@/store/locale-store';
import { useToast } from '@/components/providers/ToastProvider';
import { getFriendlyMessage } from '@/lib/error-handler';
import { apiFetch } from '@/lib/api';
import type { YouTubeSong } from '@/types';

export default function LikedSongsPage() {
  const { playSong, startSmartShuffle } = usePlayerStore();
  const locale = useLocaleStore((s) => s.locale);
  const { toast } = useToast();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['liked-songs-page'],
    queryFn: () => apiFetch<{ items: YouTubeSong[]; total: number }>('/library/liked?limit=100'),
  });

  const handleFavoritesMix = async () => {
    const res = await startSmartShuffle('favorites_mix');
    if (!res.ok) toast(getFriendlyMessage('recommendations', locale), 'info');
    else toast('Playing Favorites Mix Smart Shuffle!', 'success');
  };

  return (
    <AppShell>
      <RequireAuth>
        <div className="space-y-6">
          <div className="rounded-3xl bg-gradient-to-br from-[#7C3AED]/30 via-[#170F24] to-[#0E0917] p-4 min-[360px]:p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4 tunify-glow-soft">
            <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
              <div className="w-14 h-14 min-[360px]:w-16 min-[360px]:h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-[#7C3AED] to-[#A855F7] flex items-center justify-center tunify-btn-glow shrink-0">
                <Heart className="w-7 h-7 sm:w-9 sm:h-9 text-white fill-current" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xl min-[360px]:text-2xl sm:text-4xl font-bold text-[#F7F4FF] tracking-tight break-words">
                  Favorite Songs
                </h1>
                <p className="text-xs text-[#A196B5] mt-1">{data?.total ?? 0} saved tracks</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {data?.items && data.items.length > 0 && (
                <button
                  type="button"
                  onClick={() => playSong(data.items[0], data.items, { type: 'favorites' })}
                  className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-xs font-semibold leading-none text-white inline-flex items-center gap-2 tunify-btn-glow transition"
                >
                  <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                  <span>Play All</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleFavoritesMix}
                className="px-5 py-2.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium leading-none text-[#D8B4FE] inline-flex items-center transition"
              >
                Favorites Mix
              </button>
            </div>
          </div>

          <div className="rounded-3xl bg-white/[0.025] p-3 sm:p-4">
            {isError ? (
              <ErrorState error={error} context="music" onRetry={() => refetch()} compact />
            ) : isLoading ? (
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
