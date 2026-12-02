'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import {
  Play,
  ListMusic,
  Share2,
  Trash2,
  Heart,
  Globe,
  Lock,
  Users,
  Search,
  Plus,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { SongRow } from '@/components/music/SongRow';
import { ErrorState } from '@/components/ui/StateViews';
import { usePlayerStore } from '@/store/player-store';
import { useAuthStore } from '@/store/auth-store';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api';
import type { PlaylistDetail, YouTubeSong } from '@/types';

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000';

export default function PlaylistDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { playSong } = usePlayerStore();
  const { user } = useAuthStore();
  const { toast, notifyError } = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const [lastSearchedQuery, setLastSearchedQuery] = useState('');
  const [searchResults, setSearchResults] = useState<YouTubeSong[]>([]);
  const [searching, setSearching] = useState(false);

  const { data: playlist, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['playlist', params.id],
    queryFn: () => apiFetch<PlaylistDetail>(`/playlists/${params.id}`),
    enabled: Boolean(params.id),
  });

  // Real-time collaborative playlist Socket.IO listener (preserved cleanly without Listening Rooms!)
  useEffect(() => {
    if (!playlist?.id) return;
    const socket = io(`${SOCKET_URL}/playlists`, { withCredentials: true });
    socket.emit('playlist:join', { playlistId: playlist.id });

    const refresh = () => queryClient.invalidateQueries({ queryKey: ['playlist', params.id] });
    socket.on('playlist:updated', refresh);
    socket.on('playlist:track_added', refresh);
    socket.on('playlist:track_removed', refresh);
    socket.on('playlist:reordered', refresh);

    return () => {
      socket.emit('playlist:leave', { playlistId: playlist.id });
      socket.disconnect();
    };
  }, [playlist?.id, params.id, queryClient]);

  const handleSearchToAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = searchQuery.trim().replace(/\s+/g, ' ');
    if (searching || normalized.length < 2) return;
    if (normalized.toLowerCase() === lastSearchedQuery.toLowerCase() && searchResults.length > 0) {
      return;
    }
    setSearching(true);
    try {
      const res = await apiFetch<{ songs: YouTubeSong[] }>(
        `/search?q=${encodeURIComponent(normalized)}&limit=8`,
      );
      setSearchResults(res.songs || []);
      setLastSearchedQuery(normalized);
    } catch (err) {
      notifyError(err, 'search');
    } finally {
      setSearching(false);
    }
  };

  const handleAddSong = async (song: YouTubeSong) => {
    if (!playlist) return;
    try {
      await apiFetch(`/playlists/${playlist.id}/items`, {
        method: 'POST',
        body: JSON.stringify({
          videoId: song.videoId,
          title: song.title,
          artist: song.artist,
          channelId: song.channelId,
          channelTitle: song.channelTitle,
          thumbnailUrl: song.thumbnailUrl,
          durationSec: song.durationSec,
          genre: song.genre || undefined,
          countryCode: song.countryCode || undefined,
          language: song.language || undefined,
          contentType: song.contentType,
        }),
      });
      queryClient.invalidateQueries({ queryKey: ['playlist', params.id] });
      toast('Added to playlist', 'success');
    } catch (err) {
      notifyError(err, 'playlist_add');
    }
  };

  const handleRemoveSong = async (videoId: string) => {
    if (!playlist) return;
    try {
      await apiFetch(`/playlists/${playlist.id}/items/${videoId}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['playlist', params.id] });
      toast('Removed song from playlist', 'info');
    } catch (err) {
      notifyError(err, 'playlist');
    }
  };

  const handleDeletePlaylist = async () => {
    if (!playlist) return;
    try {
      await apiFetch(`/playlists/${playlist.id}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['library'] });
      queryClient.invalidateQueries({ queryKey: ['sidebar-library'] });
      toast('Playlist deleted', 'info');
      router.push('/library');
    } catch (err) {
      notifyError(err, 'playlist');
    }
  };

  const handleToggleFollow = async () => {
    if (!playlist || !user) return;
    try {
      const res = await apiFetch<{ following: boolean }>(`/playlists/${playlist.id}/follow`, {
        method: 'POST',
      });
      queryClient.invalidateQueries({ queryKey: ['playlist', params.id] });
      toast(res.following ? 'Following playlist' : 'Unfollowed playlist', 'success');
    } catch (err) {
      notifyError(err, 'playlist');
    }
  };

  const songs = playlist?.items?.map((i) => i.song) || [];

  return (
    <AppShell>
      {isLoading ? (
        <p className="text-xs text-[#A196B5] py-12 text-center">Loading playlist...</p>
      ) : isError ? (
        <ErrorState error={error} context="playlist" onRetry={() => refetch()} />
      ) : !playlist ? (
        <p className="text-xs text-[#A196B5] py-12 text-center">Playlist not found.</p>
      ) : (
        <div className="space-y-6">
          <div className="rounded-3xl bg-gradient-to-br from-[#231438] via-[#150E22] to-[#0E0917] p-4 min-[360px]:p-6 sm:p-8 flex flex-col sm:flex-row gap-4 sm:gap-6 items-start sm:items-end justify-between tunify-glow-soft">
            <div className="flex items-center gap-3.5 sm:gap-5 min-w-0 w-full sm:w-auto">
              <div className="w-16 h-16 min-[380px]:w-24 min-[380px]:h-24 sm:w-32 sm:h-32 rounded-2xl bg-[#7C3AED]/20 overflow-hidden flex items-center justify-center shrink-0">
                {playlist.coverUrl ? (
                  <img src={playlist.coverUrl} alt={playlist.title} className="w-full h-full object-cover" />
                ) : (
                  <ListMusic className="w-8 h-8 sm:w-10 sm:h-10 text-[#A855F7]" />
                )}
              </div>
              <div className="space-y-1 min-w-0 flex-1">
                <p className="text-[11px] sm:text-xs text-[#D8B4FE]/80 truncate">
                  {playlist.isPublic ? 'Public Playlist' : 'Private Playlist'}
                  {playlist.isCollaborative ? ' · Collaborative' : ''}
                </p>
                <h1 className="text-xl min-[380px]:text-2xl sm:text-4xl font-bold text-[#F7F4FF] tracking-tight break-words">
                  {playlist.title}
                </h1>
                <p className="text-xs text-[#A196B5]">
                  By {playlist.owner?.profile?.displayName || 'TUNIFY Listener'} · {songs.length} songs
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {songs.length > 0 && (
                <button
                  type="button"
                  onClick={() => playSong(songs[0], songs, { type: 'playlist', id: playlist.id })}
                  className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-white text-xs font-semibold leading-none inline-flex items-center gap-2 tunify-btn-glow transition"
                >
                  <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                  <span>Play</span>
                </button>
              )}
              {!playlist.isOwner && user && (
                <button
                  type="button"
                  onClick={handleToggleFollow}
                  className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium leading-none text-[#D8B4FE] inline-flex items-center gap-1.5 transition"
                >
                  <Heart className={`w-3.5 h-3.5 shrink-0 ${playlist.isFollowing ? 'fill-current text-[#A855F7]' : ''}`} />
                  <span>{playlist.isFollowing ? 'Following' : 'Follow'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(window.location.href);
                  toast('Playlist link copied', 'success');
                }}
                className="p-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] text-[#A196B5] hover:text-white inline-flex items-center justify-center transition"
                title="Share playlist"
              >
                <Share2 className="w-4 h-4" />
              </button>
              {playlist.isOwner && (
                <button
                  type="button"
                  onClick={handleDeletePlaylist}
                  className="p-2.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 inline-flex items-center justify-center transition"
                  title="Delete playlist"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Playlist Songs */}
          <div className="rounded-3xl bg-white/[0.025] p-3 sm:p-4">
            {songs.length > 0 ? (
              <div className="space-y-1">
                {songs.map((song, idx) => (
                  <SongRow
                    key={song.videoId}
                    song={song}
                    index={idx}
                    queue={songs}
                    contextType="playlist"
                    onRemove={playlist.canEditTracks ? () => handleRemoveSong(song.videoId) : undefined}
                  />
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#A196B5] py-10 text-center">
                This playlist has no songs yet. Search below or add songs anywhere in TUNIFY.
              </p>
            )}
          </div>

          {/* Quick Search to Add Songs */}
          {playlist.canEditTracks && (
            <div className="rounded-3xl bg-white/[0.025] p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#F7F4FF]">Add Songs</h2>
              <form onSubmit={handleSearchToAdd} className="flex flex-col min-[360px]:flex-row gap-2">
                <div className="flex-1 min-w-0 flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white/[0.04] focus-within:ring-1 focus-within:ring-[#A855F7]/50 transition">
                  <Search className="w-4 h-4 text-[#A855F7] shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search a song or artist to add..."
                    className="flex-1 min-w-0 bg-transparent text-xs text-[#F7F4FF] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching}
                  className="px-5 py-2.5 rounded-xl bg-[#7C3AED] hover:bg-[#A855F7] text-xs font-semibold leading-none text-white tunify-btn-glow transition shrink-0"
                >
                  {searching ? 'Searching...' : 'Search'}
                </button>
              </form>
              {searchResults.length > 0 && (
                <div className="space-y-1.5">
                  {searchResults.map((s) => (
                    <div
                      key={s.videoId}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.05] transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img src={s.thumbnailUrl} alt={s.title} className="w-12 h-8 rounded-md object-cover shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#F7F4FF] truncate">{s.title}</p>
                          <p className="text-[11px] text-[#A196B5] truncate">{s.artist}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddSong(s)}
                        className="px-3.5 py-1.5 rounded-full bg-[#7C3AED]/25 hover:bg-[#7C3AED] text-xs font-semibold leading-none text-[#D8B4FE] hover:text-white inline-flex items-center gap-1 shrink-0 transition"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        <span>Add</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
