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
import { usePlayerStore } from '@/store/player-store';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api';
import type { PlaylistSummary, YouTubeSong } from '@/types';

type TabId = 'playlists' | 'favorites' | 'artists' | 'albums' | 'recent' | 'recommended' | 'discover';

export default function LibraryPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { playSong } = usePlayerStore();
  const [tab, setTab] = useState<TabId>('playlists');
  const [newTitle, setNewTitle] = useState('');

  const { data: overview } = useQuery({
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
    } catch {
      toast('Could not create playlist', 'error');
    }
  };

  return (
    <AppShell>
      <RequireAuth>
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A855F7] uppercase tracking-widest">
                <LibraryIcon className="w-3.5 h-3.5" /> Personal Music Space
              </span>
              <h1 className="text-2xl sm:text-3xl font-black text-[#F7F4FF] mt-1">Your Library</h1>
            </div>
            <form onSubmit={handleCreatePlaylist} className="flex items-center gap-2">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="New playlist title..."
                className="rounded-full bg-[#171020] border border-white/10 px-4 py-2 text-xs text-[#F7F4FF] focus:outline-none focus:border-[#A855F7]"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-xs font-semibold text-white inline-flex items-center gap-1 transition"
              >
                <Plus className="w-3.5 h-3.5" /> Create
              </button>
            </form>
          </div>

          {/* Dedicated Smart Shuffle Button / Launcher inside Library */}
          <SmartShuffleLauncher compact />

          {/* Library Tabs */}
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'playlists', label: `Playlists (${overview?.ownPlaylists?.length ?? 0})`, icon: ListMusic },
              { id: 'favorites', label: `Favorite Songs (${overview?.likedCount ?? 0})`, icon: Heart },
              { id: 'artists', label: `Favorite Artists (${overview?.favoriteArtists?.length ?? 0})`, icon: UserCheck },
              { id: 'albums', label: `Favorite Albums (${overview?.favoriteAlbums?.length ?? 0})`, icon: Disc3 },
              { id: 'recent', label: `Recently Played (${overview?.recentlyPlayedCount ?? 0})`, icon: Clock },
              { id: 'recommended', label: 'Recommended For You', icon: Sparkles },
              { id: 'discover', label: 'Discover Weekly', icon: Sparkles },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id as TabId)}
                  className={`px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition border ${
                    tab === t.id
                      ? 'bg-[#7C3AED] text-white border-[#A855F7]'
                      : 'bg-[#171020] text-[#A196B5] border-white/[0.07] hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {t.label}
                </button>
              );
            })}
          </div>

          {/* TAB: Playlists */}
          {tab === 'playlists' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Link
                href="/liked"
                className="rounded-2xl bg-gradient-to-br from-[#7C3AED]/40 via-[#171020] to-[#171020] border border-[#A855F7]/40 p-5 flex flex-col justify-between min-h-[150px] hover:border-[#D8B4FE]/60 transition"
              >
                <Heart className="w-7 h-7 text-[#D8B4FE] fill-current" />
                <div>
                  <p className="text-base font-bold text-[#F7F4FF]">Favorite Songs</p>
                  <p className="text-xs text-[#D8B4FE]">{overview?.likedCount ?? 0} saved songs</p>
                </div>
              </Link>

              {(overview?.ownPlaylists || []).map((pl) => (
                <Link
                  key={pl.id}
                  href={`/playlists/${pl.id}`}
                  className="rounded-2xl bg-[#171020] hover:bg-[#1E152B] border border-white/[0.07] p-4 flex flex-col justify-between min-h-[150px] transition"
                >
                  <div className="w-12 h-12 rounded-xl bg-[#7C3AED]/20 overflow-hidden flex items-center justify-center">
                    {pl.coverUrl ? (
                      <img src={pl.coverUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <ListMusic className="w-5 h-5 text-[#A855F7]" />
                    )}
                  </div>
                  <div className="mt-4">
                    <p className="text-sm font-bold text-[#F7F4FF] truncate">{pl.title}</p>
                    <p className="text-xs text-[#A196B5]">
                      {pl._count?.items ?? 0} songs • {pl.isPublic ? 'Public' : 'Private'}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}

          {/* TAB: Favorite Songs */}
          {tab === 'favorites' && (
            <div className="rounded-3xl bg-[#171020] border border-white/[0.07] p-4 space-y-2">
              {liked?.items?.length ? (
                <>
                  <div className="flex justify-end pb-2">
                    <button
                      onClick={() => playSong(liked.items[0], liked.items, { type: 'favorites' })}
                      className="px-4 py-2 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-xs font-bold text-white inline-flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" /> Play Favorites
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
