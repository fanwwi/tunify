'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { X, Plus, ListMusic, Check } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/providers/ToastProvider';
import type { PlaylistSummary, Track } from '@/types';

export function AddToPlaylistModal({
  track,
  onClose,
}: {
  track: Track;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [newTitle, setNewTitle] = useState('');
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addedIds, setAddedIds] = useState<string[]>([]);

  const { data, isLoading } = useQuery({
    queryKey: ['my-playlists-picker'],
    queryFn: () => apiFetch<{ ownPlaylists: PlaylistSummary[] }>('/library'),
  });

  const handleAdd = async (playlistId: string) => {
    setAddingId(playlistId);
    try {
      await apiFetch(`/playlists/${playlistId}/tracks`, {
        method: 'POST',
        body: JSON.stringify({ trackId: track.id }),
      });
      setAddedIds((prev) => [...prev, playlistId]);
      queryClient.invalidateQueries({ queryKey: ['playlist', playlistId] });
      toast('Track added to playlist', 'success');
    } catch (err) {
      toast((err as Error).message || 'Could not add track', 'error');
    } finally {
      setAddingId(null);
    }
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    try {
      const created = await apiFetch<PlaylistSummary>('/playlists', {
        method: 'POST',
        body: JSON.stringify({ title: newTitle.trim(), isPublic: true }),
      });
      await apiFetch(`/playlists/${created.id}/tracks`, {
        method: 'POST',
        body: JSON.stringify({ trackId: track.id }),
      });
      queryClient.invalidateQueries({ queryKey: ['sidebar-library'] });
      queryClient.invalidateQueries({ queryKey: ['my-playlists-picker'] });
      toast(`Created "${created.title}" and added track`, 'success');
      onClose();
    } catch (err) {
      toast((err as Error).message || 'Failed to create playlist', 'error');
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-[#1E162A] border border-white/10 p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-semibold text-[#F7F4FF]">Add to Playlist</h3>
            <p className="text-xs text-[#A196B5] truncate max-w-[300px]">
              {track.title} — {track.artist.name}
            </p>
          </div>
          <button onClick={onClose} className="text-[#A196B5] hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleCreateAndAdd} className="flex gap-2 mb-4">
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="New playlist name..."
            className="flex-1 px-3 py-2 rounded-xl bg-[#090710] border border-white/10 text-xs text-white placeholder-[#A196B5] focus:outline-none focus:border-[#A855F7]"
          />
          <button
            type="submit"
            className="px-3.5 py-2 rounded-xl bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-xs font-semibold transition flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Create
          </button>
        </form>

        <div className="max-h-60 overflow-y-auto space-y-1.5">
          {isLoading ? (
            <p className="text-xs text-[#A196B5] py-6 text-center">Loading your playlists...</p>
          ) : !data?.ownPlaylists?.length ? (
            <p className="text-xs text-[#A196B5] py-6 text-center">
              No playlists yet. Create one above!
            </p>
          ) : (
            data.ownPlaylists.map((pl) => {
              const added = addedIds.includes(pl.id);
              return (
                <button
                  key={pl.id}
                  disabled={addingId === pl.id || added}
                  onClick={() => handleAdd(pl.id)}
                  className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#171020] hover:bg-white/[0.06] transition text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[#7C3AED]/15 flex items-center justify-center shrink-0">
                      <ListMusic className="w-4 h-4 text-[#A855F7]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#F7F4FF] truncate">{pl.title}</p>
                      <p className="text-[11px] text-[#A196B5]">
                        {pl._count?.tracks ?? 0} tracks
                      </p>
                    </div>
                  </div>
                  {added ? (
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Plus className="w-4 h-4 text-[#A196B5] shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
