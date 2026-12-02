'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Library as LibraryIcon,
  Heart,
  ListMusic,
  Plus,
  Clock,
  Sparkles,
  UserCheck,
  Disc3,
  Play,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { SongRow } from '@/components/music/SongRow';
import { SongCard } from '@/components/music/SongCard';
import { SmartShuffleLauncher } from '@/components/music/SmartShuffleLauncher';
import { ErrorState } from '@/components/ui/StateViews';
import { usePlayerStore } from '@/store/player-store';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api';
import type { PlaylistSummary, YouTubeSong } from '@/types';

type TabId = 'playlists' | 'favorites' | 'artists' | 'albums' | 'recent' | 'recommended' | 'discover';

export default function LibraryPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast, notifyError } = useToast();
  const { playSong } = usePlayerStore();
  const [tab, setTab] = useState<TabId>('playlists');
  const [newTitle, setNewTitle] = useState('');

  const { data: overview, isError: overviewError, error: overviewErrObj, refetch: refetchOverview } = useQuery({
    queryKey: ['library'],
    queryFn: () =>
      apiFetch<{
        likedCount: number;
        recentlyPlayedCount: number;
        ownPlaylists: PlaylistSummary[];
        followedPlaylists: PlaylistSummary[];
        favoriteArtists: Array<{
          id: string;
          channelId: string;
          artistName: string;
          thumbnailUrl?: string | null;
          countryCode?: string | null;
        }>;
        favoriteAlbums: Array<{
          id: string;
          albumKey: string;
          title: string;
          artistName: string;
          thumbnailUrl?: string | null;
        }>;
      }>('/library'),
  });

  const { data: liked } = useQuery({
    queryKey: ['library-liked'],
    queryFn: () => apiFetch<{ items: YouTubeSong[]; total: number }>('/library/liked?limit=50'),
    enabled: tab === 'favorites',
  });

  const { data: recent } = useQuery({
    queryKey: ['playback-recent'],
    queryFn: () => apiFetch<{ uniqueSongs: YouTubeSong[] }>('/playback/recent?limit=30'),
    enabled: tab === 'recent',
  });

  const { data: recommended } = useQuery({
    queryKey: ['library-recommended'],
    queryFn: () => apiFetch<{ items: YouTubeSong[] }>('/smart-shuffle/recommended-for-you?limit=12'),
    enabled: tab === 'recommended',
  });

  const { data: discoverWeekly } = useQuery({
    queryKey: ['library-discover-weekly'],
    queryFn: () => apiFetch<{ items: YouTubeSong[]; subtitle?: string }>('/smart-shuffle/discover-weekly?limit=12'),
    enabled: tab === 'discover',
  });

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    try {
      const created = await apiFetch<PlaylistSummary>('/playlists', {
        method: 'POST',
        body: JSON.stringify({ title: newTitle.trim(), isPublic: true }),
      });
      setNewTitle('');
      queryClient.invalidateQueries({ queryKey: ['library'] });
      queryClient.invalidateQueries({ queryKey: ['sidebar-library'] });
      toast('Playlist created', 'success');
      router.push(`/playlists/${created.id}`);
    } catch (err) {
      notifyError(err, 'playlist_create');
    }
  };

  return (
    <AppShell>
      <RequireAuth>
        <div className="space-y-6">
          {overviewError && (
            <ErrorState error={overviewErrObj} context="music" onRetry={() => refetchOverview()} />
          )}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#F7F4FF] tracking-tight">Library</h1>
            </div>
            <form onSubmit={handleCreatePlaylist} className="flex items-center gap-2 w-full sm:w-auto min-w-0">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="New playlist title..."
                className="min-w-0 flex-1 sm:w-52 rounded-full bg-white/[0.045] focus:bg-white/[0.07] px-3.5 py-2 text-xs text-[#F7F4FF] focus:outline-none focus:ring-1 focus:ring-[#A855F7]/50 transition"
              />
              <button
                type="submit"
                className="px-3.5 sm:px-4 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-xs font-semibold leading-none text-white inline-flex items-center gap-1.5 shrink-0 tunify-btn-glow transition"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Create</span>
              </button>
            </form>
          </div>

          <SmartShuffleLauncher compact />

          {/* Clean Tabs without decorative icons */}
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'playlists', label: `Playlists (${overview?.ownPlaylists?.length ?? 0})` },
              { id: 'favorites', label: `Favorites (${overview?.likedCount ?? 0})` },
              { id: 'artists', label: `Artists (${overview?.favoriteArtists?.length ?? 0})` },
              { id: 'albums', label: `Albums (${overview?.favoriteAlbums?.length ?? 0})` },
              { id: 'recent', label: `Recent (${overview?.recentlyPlayedCount ?? 0})` },
              { id: 'recommended', label: 'Recommended' },
              { id: 'discover', label: 'Discover Weekly' },
            ].map((t) => (
              <button
                type="button"
                key={t.id}
                onClick={() => setTab(t.id as TabId)}
                className={`px-4 py-2 rounded-full text-xs font-medium leading-none transition ${
                  tab === t.id
                    ? 'bg-[#7C3AED] text-white tunify-btn-glow'
                    : 'bg-white/[0.045] text-[#A196B5] hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* TAB: Playlists */}
          {tab === 'playlists' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Link
                href="/liked"
                className="rounded-2xl bg-gradient-to-br from-[#7C3AED]/35 via-[#1C102E] to-[#130C1E] p-5 flex flex-col justify-between min-h-[150px] tunify-glow-soft hover:brightness-110 transition"
              >
                <Heart className="w-6 h-6 text-[#D8B4FE] fill-current" />
                <div>
                  <p className="text-base font-bold text-[#F7F4FF]">Favorite Songs</p>
                  <p className="text-xs text-[#D8B4FE]/85 mt-0.5">{overview?.likedCount ?? 0} saved songs</p>
                </div>
              </Link>

              {(overview?.ownPlaylists || []).map((pl) => (
                <Link
                  key={pl.id}
                  href={`/playlists/${pl.id}`}
                  className="rounded-2xl bg-white/[0.025] hover:bg-white/[0.06] p-4 flex flex-col justify-between min-h-[150px] transition"
                >
                  <div className="w-12 h-12 rounded-xl bg-[#7C3AED]/18 overflow-hidden flex items-center justify-center">
                    {pl.coverUrl ? (
                      <img src={pl.coverUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <ListMusic className="w-5 h-5 text-[#A855F7]" />
                    )}
                  </div>
                  <div className="mt-4">
                    <p className="text-sm font-semibold text-[#F7F4FF] truncate">{pl.title}</p>
                    <p className="text-xs text-[#A196B5] mt-0.5">
                      {pl._count?.items ?? 0} songs · {pl.isPublic ? 'Public' : 'Private'}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}

          {/* TAB: Favorite Songs */}
          {tab === 'favorites' && (
            <div className="rounded-3xl bg-white/[0.025] p-3 sm:p-4 space-y-2">
              {liked?.items?.length ? (
                <>
                  <div className="flex justify-end pb-2">
                    <button
                      type="button"
                      onClick={() => playSong(liked.items[0], liked.items, { type: 'favorites' })}
                      className="px-4 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-xs font-semibold leading-none text-white inline-flex items-center gap-2 tunify-btn-glow"
                    >
                      <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                      <span>Play Favorites</span>
                    </button>
                  </div>
                  {liked.items.map((song, idx) => (
                    <SongRow key={song.videoId} song={song} index={idx} queue={liked.items} contextType="favorites" />
                  ))}
                </>
              ) : (
                <p className="text-xs text-[#A196B5] py-10 text-center">
                  No Favorite Songs saved yet. Tap the heart icon on any YouTube music track to save it here.
                </p>
              )}
            </div>
          )}

          {/* TAB: Favorite Artists */}
          {tab === 'artists' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
              {overview?.favoriteArtists?.length ? (
                overview.favoriteArtists.map((a) => (
                  <Link
                    key={a.id}
                    href={`/channel/${a.channelId}?name=${encodeURIComponent(a.artistName)}`}
                    className="rounded-2xl bg-[#171020] hover:bg-[#1E152B] border border-white/[0.07] p-4 text-center transition"
                  >
                    <div className="w-16 h-16 mx-auto rounded-full bg-[#7C3AED]/20 overflow-hidden mb-2 flex items-center justify-center">
                      {a.thumbnailUrl ? (
                        <img src={a.thumbnailUrl} alt={a.artistName} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-lg font-bold text-[#D8B4FE]">
                          {a.artistName.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-bold text-[#F7F4FF] truncate">{a.artistName}</p>
                    <p className="text-[10px] text-[#A196B5]">Favorite Artist</p>
                  </Link>
                ))
              ) : (
                <p className="col-span-full text-xs text-[#A196B5] py-10 text-center">
                  Follow artists from any channel page to see them here.
                </p>
              )}
            </div>
          )}

          {/* TAB: Favorite Albums */}
          {tab === 'albums' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {overview?.favoriteAlbums?.length ? (
                overview.favoriteAlbums.map((alb) => (
                  <div
                    key={alb.id}
                    className="rounded-2xl bg-[#171020] border border-white/[0.07] p-4 space-y-2"
                  >
                    {alb.thumbnailUrl && (
                      <img src={alb.thumbnailUrl} alt={alb.title} className="w-full aspect-video rounded-xl object-cover" />
                    )}
                    <p className="text-sm font-bold text-[#F7F4FF] truncate">{alb.title}</p>
                    <p className="text-xs text-[#A196B5] truncate">{alb.artistName}</p>
                  </div>
                ))
              ) : (
                <p className="col-span-full text-xs text-[#A196B5] py-10 text-center">
                  No Favorite Albums saved yet.
                </p>
              )}
            </div>
          )}

          {/* TAB: Recently Played */}
          {tab === 'recent' && (
            <div className="rounded-3xl bg-[#171020] border border-white/[0.07] p-4 space-y-1">
              {recent?.uniqueSongs?.length ? (
                recent.uniqueSongs.map((song, idx) => (
                  <SongRow key={`${song.videoId}-${idx}`} song={song} index={idx} queue={recent.uniqueSongs} contextType="recent" />
                ))
              ) : (
                <p className="text-xs text-[#A196B5] py-10 text-center">
                  Songs you play in TUNIFY will appear here.
                </p>
              )}
            </div>
          )}

          {/* TAB: Recommended For You */}
          {tab === 'recommended' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {recommended?.items?.length ? (
                recommended.items.map((song) => (
                  <SongCard key={song.videoId} song={song} queue={recommended.items} contextType="smart_shuffle" />
                ))
              ) : (
                <p className="col-span-full text-xs text-[#A196B5] py-10 text-center">
                  Listen to a few tracks or save favorites to personalize Recommended For You.
                </p>
              )}
            </div>
          )}

          {/* TAB: Discover Weekly */}
          {tab === 'discover' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {discoverWeekly?.items?.length ? (
                discoverWeekly.items.map((song) => (
                  <SongCard key={song.videoId} song={song} queue={discoverWeekly.items} contextType="smart_shuffle" />
                ))
              ) : (
                <p className="col-span-full text-xs text-[#A196B5] py-10 text-center">
                  Discover Weekly updates with fresh artists once live YouTube discovery is active.
                </p>
              )}
            </div>
          )}
        </div>
      </RequireAuth>
    </AppShell>
  );
}
