'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import {
  Play,
  Share2,
  Heart,
  Pencil,
  Trash2,
  Upload,
  Lock,
  Globe,
  Users,
  Check,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { apiFetch, SOCKET_URL } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { usePlayerStore } from '@/store/player-store';
import { TrackRow } from '@/components/music/TrackRow';
import { useToast } from '@/components/providers/ToastProvider';
import { formatDuration, getFallbackGradient } from '@/lib/format';
import type { PlaylistDetail } from '@/types';

export default function PlaylistPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { playTrack } = usePlayerStore();
  const { toast } = useToast();

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [isCollaborative, setIsCollaborative] = useState(false);
  const [liveSyncConnected, setLiveSyncConnected] = useState(false);

  const { data: playlist, isLoading } = useQuery({
    queryKey: ['playlist', params.id],
    queryFn: () => apiFetch<PlaylistDetail>(`/playlists/${params.id}`),
  });

  useEffect(() => {
    if (playlist) {
      setTitle(playlist.title);
      setDescription(playlist.description || '');
      setIsPublic(playlist.isPublic);
      setIsCollaborative(playlist.isCollaborative);
    }
  }, [playlist?.id, playlist?.title, playlist?.description, playlist?.isPublic, playlist?.isCollaborative]);

  // Real-time collaborative playlist Socket.IO sync
  useEffect(() => {
    if (!playlist?.id) return;
    const socket = io(`${SOCKET_URL}/playlists`, { transports: ['websocket', 'polling'] });
    socket.on('connect', () => {
      setLiveSyncConnected(true);
      socket.emit('playlist:join', { playlistId: playlist.id });
    });
    const refresh = () => {
      queryClient.invalidateQueries({ queryKey: ['playlist', params.id] });
    };
    socket.on('playlist:updated', refresh);
    socket.on('playlist:track_added', refresh);
    socket.on('playlist:track_removed', refresh);
    socket.on('playlist:reordered', refresh);

    return () => {
      socket.emit('playlist:leave', { playlistId: playlist.id });
      socket.disconnect();
      setLiveSyncConnected(false);
    };
  }, [playlist?.id, params.id, queryClient]);

  const tracks = playlist?.tracks.map((pt) => pt.track) ?? [];
  const totalSec = tracks.reduce((s, t) => s + (t.duration || 0), 0);

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playlist) return;
    try {
      await apiFetch(`/playlists/${playlist.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title, description, isPublic, isCollaborative }),
      });
      setEditing(false);
      queryClient.invalidateQueries({ queryKey: ['playlist', params.id] });
      queryClient.invalidateQueries({ queryKey: ['sidebar-library'] });
      toast('Playlist updated', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !playlist) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      await apiFetch(`/playlists/${playlist.id}/cover`, {
        method: 'POST',
        body: fd,
      });
      queryClient.invalidateQueries({ queryKey: ['playlist', params.id] });
      toast('Playlist cover updated', 'success');
    } catch (err) {
      toast((err as Error).message || 'Upload failed', 'error');
    }
  };

  const handleRemoveTrack = async (trackId: string) => {
    if (!playlist) return;
    try {
      await apiFetch(`/playlists/${playlist.id}/tracks/${trackId}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['playlist', params.id] });
      toast('Track removed', 'info');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleMoveTrack = async (idx: number, direction: -1 | 1) => {
    if (!playlist) return;
    const target = idx + direction;
    if (target < 0 || target >= tracks.length) return;
    const ids = tracks.map((t) => t.id);
    const [moved] = ids.splice(idx, 1);
    ids.splice(target, 0, moved);
    try {
      await apiFetch(`/playlists/${playlist.id}/reorder`, {
        method: 'PUT',
        body: JSON.stringify({ trackIds: ids }),
      });
      queryClient.invalidateQueries({ queryKey: ['playlist', params.id] });
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleFollow = async () => {
    if (!user || !playlist) {
      toast('Sign in to follow playlists', 'info');
      return;
    }
    try {
      const res = await apiFetch<{ following: boolean }>(`/playlists/${playlist.id}/follow`, {
        method: 'POST',
      });
      queryClient.invalidateQueries({ queryKey: ['playlist', params.id] });
      toast(res.following ? 'Playlist saved to library' : 'Unfollowed playlist', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleShare = async () => {
    if (!playlist) return;
    const url = `${window.location.origin}/playlists/${playlist.shareCode}`;
    await navigator.clipboard.writeText(url).catch(() => {});
    toast('Public playlist URL copied to clipboard', 'success');
  };

  const handleDelete = async () => {
    if (!playlist || !confirm(`Delete "${playlist.title}" permanently?`)) return;
    try {
      await apiFetch(`/playlists/${playlist.id}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['sidebar-library'] });
      toast('Playlist deleted', 'info');
      router.push('/library');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  return (
    <AppShell>
      {isLoading ? (
        <div className="py-20 text-center text-sm text-[#A196B5]">Loading playlist...</div>
      ) : !playlist ? (
        <div className="py-20 text-center text-sm text-[#A196B5]">
          Playlist not found or private.
        </div>
      ) : (
        <div className="space-y-8">
          <section className="rounded-3xl bg-gradient-to-br from-[#A855F7]/15 via-[#171020] to-[#090710] border border-white/[0.08] p-6 md:p-8 flex flex-col sm:flex-row items-center sm:items-end gap-7">
            <div className="relative group w-48 h-48 md:w-56 md:h-56 rounded-2xl overflow-hidden shrink-0 shadow-2xl border border-white/10">
              {playlist.coverUrl ? (
                <img src={playlist.coverUrl} alt={playlist.title} className="w-full h-full object-cover" />
              ) : (
                <div
                  className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(playlist.id)} flex items-center justify-center p-5 text-center font-bold text-xl`}
                >
                  {playlist.title}
                </div>
              )}
              {playlist.isOwner && (
                <label className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition flex flex-col items-center justify-center cursor-pointer text-xs font-medium text-white gap-1.5">
                  <Upload className="w-5 h-5 text-[#A855F7]" />
                  Change Cover
                  <input type="file" accept="image/*" className="hidden" onChange={handleCoverUpload} />
                </label>
              )}
            </div>

            <div className="flex-1 text-center sm:text-left">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs font-semibold uppercase tracking-widest text-[#A855F7]">
                <span>{playlist.isEditorial ? 'Editorial Playlist' : 'Playlist'}</span>
                {playlist.isPublic ? (
                  <span className="inline-flex items-center gap-1 text-[#A196B5] normal-case tracking-normal">
                    <Globe className="w-3 h-3" /> Public
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[#A196B5] normal-case tracking-normal">
                    <Lock className="w-3 h-3" /> Private
                  </span>
                )}
                {playlist.isCollaborative && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 normal-case tracking-normal">
                    <Users className="w-3 h-3" /> Collaborative {liveSyncConnected && '• Live'}
                  </span>
                )}
              </div>

              {editing ? (
                <form onSubmit={handleSaveMeta} className="mt-3 space-y-3 max-w-lg">
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                    className="w-full px-3.5 py-2 rounded-xl bg-[#090710] border border-white/15 text-sm text-white"
                  />
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={2}
                    placeholder="Description..."
                    className="w-full px-3.5 py-2 rounded-xl bg-[#090710] border border-white/15 text-xs text-white"
                  />
                  <div className="flex flex-wrap gap-4 text-xs text-[#A196B5]">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isPublic}
                        onChange={(e) => setIsPublic(e.target.checked)}
                      />
                      Public playlist
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isCollaborative}
                        onChange={(e) => setIsCollaborative(e.target.checked)}
                      />
                      Collaborative (real-time edits)
                    </label>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-lg bg-[#7C3AED] text-[#F7F4FF] text-xs font-semibold flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" /> Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="px-4 py-1.5 rounded-lg bg-white/10 text-xs flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" /> Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <h1 className="text-3xl md:text-5xl font-bold text-[#F7F4FF] mt-1">
                    {playlist.title}
                  </h1>
                  {playlist.description && (
                    <p className="text-sm text-[#A196B5] mt-2 max-w-2xl">{playlist.description}</p>
                  )}
                  <p className="text-xs text-[#A196B5] mt-3">
                    Curated by{' '}
                    <span className="text-[#F7F4FF] font-medium">
                      {playlist.owner?.profile?.displayName || 'TUNIFY'}
                    </span>{' '}
                    • {tracks.length} tracks • {formatDuration(totalSec)} •{' '}
                    {playlist._count?.followers ?? 0} followers
                  </p>
                </>
              )}

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 mt-5">
                {tracks[0] && (
                  <button
                    onClick={() =>
                      playTrack(tracks[0], tracks, { type: 'playlist', id: playlist.id })
                    }
                    className="px-6 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-sm font-semibold transition flex items-center gap-2"
                  >
                    <Play className="w-4 h-4 fill-current" /> Play Playlist
                  </button>
                )}

                {!playlist.isOwner && playlist.isPublic && (
                  <button
                    onClick={handleFollow}
                    className={`px-4 py-2.5 rounded-full text-xs font-semibold border transition flex items-center gap-1.5 ${
                      playlist.isFollowing
                        ? 'bg-[#7C3AED]/20 border-[#A855F7]/40 text-[#A855F7]'
                        : 'bg-[#1E162A] border-white/10 text-white hover:bg-white/10'
                    }`}
                  >
                    <Heart className={`w-3.5 h-3.5 ${playlist.isFollowing ? 'fill-current' : ''}`} />
                    {playlist.isFollowing ? 'Following' : 'Follow'}
                  </button>
                )}

                <button
                  onClick={handleShare}
                  className="px-4 py-2.5 rounded-full bg-[#1E162A] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#F7F4FF] flex items-center gap-1.5 transition"
                >
                  <Share2 className="w-3.5 h-3.5" /> Share
                </button>

                {playlist.isOwner && !editing && (
                  <>
                    <button
                      onClick={() => setEditing(true)}
                      className="px-4 py-2.5 rounded-full bg-[#1E162A] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#F7F4FF] flex items-center gap-1.5 transition"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </button>
                    <button
                      onClick={handleDelete}
                      className="px-4 py-2.5 rounded-full bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-xs font-medium text-rose-300 flex items-center gap-1.5 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </>
                )}
              </div>
            </div>
          </section>

          <section className="rounded-2xl bg-[#171020] border border-white/[0.06] p-2">
            {tracks.length === 0 ? (
              <div className="py-14 text-center text-sm text-[#A196B5]">
                This playlist is empty. Click the <strong>+</strong> button on any track in TUNIFY
                to add songs here.
              </div>
            ) : (
              tracks.map((track, idx) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  index={idx}
                  queue={tracks}
                  context={{ type: 'playlist', id: playlist.id }}
                  onRemove={playlist.canEditTracks ? () => handleRemoveTrack(track.id) : undefined}
                  onMoveUp={
                    playlist.canEditTracks && idx > 0
                      ? () => handleMoveTrack(idx, -1)
                      : undefined
                  }
                  onMoveDown={
                    playlist.canEditTracks && idx < tracks.length - 1
                      ? () => handleMoveTrack(idx, 1)
                      : undefined
                  }
                />
              ))
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}
