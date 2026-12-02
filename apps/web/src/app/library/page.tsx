'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Heart,
  Plus,
  Search,
  LayoutGrid,
  List,
  ListMusic,
  BarChart3,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { PlaylistCard, ArtistCard } from '@/components/music/MediaCards';
import { useToast } from '@/components/providers/ToastProvider';
import { getFallbackGradient } from '@/lib/format';
import type { ArtistSummary, PlaylistSummary } from '@/types';

interface LibraryOverview {
  likedCount: number;
  ownPlaylists: PlaylistSummary[];
  followedPlaylists: PlaylistSummary[];
  followedArtists: ArtistSummary[];
}

export default function LibraryPage() {
  const { user } = useAuthStore();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [isCollaborative, setIsCollaborative] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  // Mobile-friendly search, filter, sort, and view mode controls
  const [filterText, setFilterText] = useState('');
  const [sectionFilter, setSectionFilter] = useState<'all' | 'playlists' | 'artists'>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'alpha' | 'tracks'>('recent');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const { data, isLoading } = useQuery({
    queryKey: ['library', user?.id],
    queryFn: () => apiFetch<LibraryOverview>('/library'),
    enabled: Boolean(user),
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    try {
      const created = await apiFetch<PlaylistSummary>('/playlists', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim(),
          description: newDesc.trim() || undefined,
          isPublic,
          isCollaborative,
        }),
      });
      setNewTitle('');
      setNewDesc('');
      setShowCreate(false);
      queryClient.invalidateQueries({ queryKey: ['library'] });
      queryClient.invalidateQueries({ queryKey: ['sidebar-library'] });
      toast('Playlist created', 'success');
      router.push(`/playlists/${created.id}`);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const filteredPlaylists = useMemo(() => {
    const combined = [
      ...(data?.ownPlaylists ?? []),
      ...(data?.followedPlaylists ?? []),
    ];
    const q = filterText.trim().toLowerCase();
    const filtered = q
      ? combined.filter((p) => p.title.toLowerCase().includes(q))
      : combined;

    if (sortBy === 'alpha') {
      return [...filtered].sort((a, b) => a.title.localeCompare(b.title));
    }
    if (sortBy === 'tracks') {
      return [...filtered].sort((a, b) => (b._count?.tracks ?? 0) - (a._count?.tracks ?? 0));
    }
    return filtered;
  }, [data, filterText, sortBy]);

  const filteredArtists = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = data?.followedArtists ?? [];
    const filtered = q ? list.filter((a) => a.name.toLowerCase().includes(q)) : list;
    return sortBy === 'alpha'
      ? [...filtered].sort((a, b) => a.name.localeCompare(b.name))
      : filtered;
  }, [data, filterText, sortBy]);

  return (
    <AppShell>
      <RequireAuth>
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#F7F4FF]">Your Library</h1>
              <p className="text-xs sm:text-sm text-[#A196B5] mt-0.5">
                Playlists, liked songs, and followed artists synced to your account.
              </p>
            </div>
            <button
              onClick={() => setShowCreate((v) => !v)}
              className="px-4 sm:px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-xs sm:text-sm font-semibold transition flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> New Playlist
            </button>
          </div>

          {showCreate && (
            <form
              onSubmit={handleCreate}
              className="rounded-2xl bg-[#171020] border border-[#A855F7]/30 p-5 space-y-4 max-w-xl"
            >
              <h2 className="text-base font-semibold text-[#F7F4FF]">Create Playlist</h2>
              <input
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Playlist title"
                className="w-full px-4 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-sm text-white"
              />
              <textarea
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                rows={2}
                placeholder="Optional description..."
                className="w-full px-4 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-sm text-white"
              />
              <div className="flex flex-wrap gap-5 text-xs text-[#A196B5]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPublic}
                    onChange={(e) => setIsPublic(e.target.checked)}
                  />
                  Public
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isCollaborative}
                    onChange={(e) => setIsCollaborative(e.target.checked)}
                  />
                  Collaborative (Socket.IO)
                </label>
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#7C3AED] text-[#F7F4FF] text-xs font-semibold"
                >
                  Create Playlist
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2.5 rounded-xl bg-white/10 text-xs"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Quick Action Cards: Liked Songs & History */}
          <div className="grid sm:grid-cols-2 gap-3.5">
            <Link
              href="/liked"
              className="rounded-2xl bg-gradient-to-r from-[#A855F7]/25 via-[#6D28D9]/20 to-[#1E162A] border border-[#A855F7]/30 p-4 sm:p-5 hover:border-[#A855F7]/60 transition flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-[#7C3AED] text-[#F7F4FF] flex items-center justify-center shrink-0">
                  <Heart className="w-6 h-6 fill-current" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-[#F7F4FF]">Liked Songs</h2>
                  <p className="text-xs text-[#D8B4FE]">{data?.likedCount ?? 0} saved tracks</p>
                </div>
              </div>
              <span className="text-xs font-medium text-[#A855F7]">Open →</span>
            </Link>

            <Link
              href="/history"
              className="rounded-2xl bg-[#171020] border border-white/[0.08] p-4 sm:p-5 hover:border-[#A855F7]/40 transition flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-[#1E162A] text-[#A855F7] flex items-center justify-center shrink-0 border border-white/10">
                  <BarChart3 className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-[#F7F4FF]">
                    History & Analytics
                  </h2>
                  <p className="text-xs text-[#A196B5]">Listening stats & taste DNA</p>
                </div>
              </div>
              <span className="text-xs font-medium text-[#A196B5]">View →</span>
            </Link>
          </div>

          {/* Search, Filter, Sort, and Grid/List Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#A196B5] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter playlists or artists..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#171020] border border-white/10 text-xs text-white focus:outline-none focus:border-[#A855F7]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'playlists', 'artists'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setSectionFilter(f)}
                  className={`px-3 py-2 rounded-xl text-xs font-medium capitalize transition ${
                    sectionFilter === f
                      ? 'bg-[#7C3AED]/20 text-[#A855F7] border border-[#A855F7]/40'
                      : 'bg-[#171020] text-[#A196B5] border border-white/10'
                  }`}
                >
                  {f}
                </button>
              ))}

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="px-3 py-2 rounded-xl bg-[#171020] border border-white/10 text-xs text-[#F7F4FF]"
              >
                <option value="recent">Recent</option>
                <option value="alpha">A–Z</option>
                <option value="tracks">Most Tracks</option>
              </select>

              <div className="flex rounded-xl bg-[#171020] border border-white/10 p-0.5">
                <button
                  onClick={() => setViewMode('grid')}
                  aria-label="Grid view"
                  className={`p-1.5 rounded-lg transition ${
                    viewMode === 'grid' ? 'bg-[#7C3AED] text-[#F7F4FF]' : 'text-[#A196B5]'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  aria-label="List view"
                  className={`p-1.5 rounded-lg transition ${
                    viewMode === 'list' ? 'bg-[#7C3AED] text-[#F7F4FF]' : 'text-[#A196B5]'
                  }`}
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {isLoading ? (
            <p className="text-sm text-[#A196B5]">Loading library...</p>
          ) : (
            <>
              {(sectionFilter === 'all' || sectionFilter === 'playlists') && (
                <section>
                  <h2 className="text-lg font-bold text-[#F7F4FF] mb-3.5">
                    Playlists ({filteredPlaylists.length})
                  </h2>
                  {filteredPlaylists.length === 0 ? (
                    <p className="text-sm text-[#A196B5]">
                      No playlists found. Tap &ldquo;New Playlist&rdquo; to create one.
                    </p>
                  ) : viewMode === 'grid' ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
                      {filteredPlaylists.map((pl) => (
                        <PlaylistCard key={pl.id} playlist={pl} />
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {filteredPlaylists.map((pl) => (
                        <Link
                          key={pl.id}
                          href={`/playlists/${pl.id}`}
                          className="flex items-center gap-3.5 p-2.5 rounded-2xl bg-[#171020] hover:bg-[#1E162A] border border-white/[0.06] transition"
                        >
                          <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0">
                            {pl.coverUrl ? (
                              <img src={pl.coverUrl} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <div
                                className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(pl.id)} flex items-center justify-center`}
                              >
                                <ListMusic className="w-5 h-5 text-white/70" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-[#F7F4FF] truncate">
                              {pl.title}
                            </p>
                            <p className="text-xs text-[#A196B5]">
                              {pl._count?.tracks ?? 0} tracks •{' '}
                              {pl.isPublic ? 'Public' : 'Private'}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {(sectionFilter === 'all' || sectionFilter === 'artists') && (
                <section>
                  <h2 className="text-lg font-bold text-[#F7F4FF] mb-3.5">
                    Followed Artists ({filteredArtists.length})
                  </h2>
                  {filteredArtists.length === 0 ? (
                    <p className="text-sm text-[#A196B5]">
                      Follow artists from Explore or Search to see them here.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
                      {filteredArtists.map((artist) => (
                        <ArtistCard key={artist.id} artist={artist} />
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </RequireAuth>
    </AppShell>
  );
}
