'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { X, Plus, ListMusic, Check } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/providers/ToastProvider';
import type { PlaylistSummary, YouTubeSong } from '@/types';

export function AddToPlaylistModal({
  song,
  onClose,
}: {
  song: YouTubeSong;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [newTitle, setNewTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [addedIds, setAddedIds] = useState<string[]>([]);

  const { data } = useQuery({
    queryKey: ['library'],
    queryFn: () => apiFetch<{ ownPlaylists: PlaylistSummary[] }>('/library'),
  });

  const handleAdd = async (playlistId: string) => {
    try {
      await apiFetch(`/playlists/${playlistId}/items`, {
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
      setAddedIds((prev) => [...prev, playlistId]);
      queryClient.invalidateQueries({ queryKey: ['playlist', playlistId] });
      queryClient.invalidateQueries({ queryKey: ['library'] });
      toast('Added song to playlist', 'success');
    } catch (err) {
      toast((err as Error).message || 'Already in playlist', 'info');
    }
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      const pl = await apiFetch<PlaylistSummary>('/playlists', {
        method: 'POST',
        body: JSON.stringify({ title: newTitle.trim(), isPublic: true }),
      });
      await handleAdd(pl.id);
      setNewTitle('');
      queryClient.invalidateQueries({ queryKey: ['sidebar-library'] });
    } catch {
      toast('Failed to create playlist', 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#171020] border border-white/10 p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#F7F4FF]">Add to Playlist</h3>
            <p className="text-xs text-[#A196B5] truncate max-w-[300px]">
              {song.title} — {song.artist}
            </p>
          </div>
          <button onClick={onClose} className="text-[#A196B5] hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleCreateAndAdd} className="flex gap-2">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="New playlist name..."
            className="flex-1 rounded-xl bg-[#090710] border border-white/10 px-3 py-2 text-xs text-[#F7F4FF] placeholder:text-[#A196B5]/60 focus:outline-none focus:border-[#7C3AED]"
          />
          <button
            type="submit"
            disabled={creating || !newTitle.trim()}
            className="px-3.5 py-2 rounded-xl bg-[#7C3AED] hover:bg-[#A855F7] text-xs font-semibold text-white inline-flex items-center gap-1 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" /> Create
          </button>
        </form>

        <div className="max-h-64 overflow-y-auto space-y-1.5">
          {data?.ownPlaylists?.length ? (
            data.ownPlaylists.map((pl) => {
              const added = addedIds.includes(pl.id);
              return (
                <button
                  key={pl.id}
                  onClick={() => handleAdd(pl.id)}
                  className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] transition text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[#7C3AED]/20 flex items-center justify-center shrink-0 overflow-hidden">
                      {pl.coverUrl ? (
                        <img src={pl.coverUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <ListMusic className="w-4 h-4 text-[#A855F7]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#F7F4FF] truncate">{pl.title}</p>
                      <p className="text-[11px] text-[#A196B5]">
                        {pl._count?.items ?? 0} songs
                      </p>
                    </div>
                  </div>
                  {added ? (
                    <span className="text-emerald-400">
                      <Check className="w-4 h-4" />
                    </span>
                  ) : (
                    <Plus className="w-4 h-4 text-[#A196B5]" />
                  )}
                </button>
              );
            })
          ) : (
            <p className="text-xs text-[#A196B5] text-center py-6">
              Create your first playlist above to save this song.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
