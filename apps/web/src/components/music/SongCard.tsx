'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Play, Pause, Heart, Plus, ExternalLink } from 'lucide-react';
import { usePlayerStore } from '@/store/player-store';
import { useAuthStore } from '@/store/auth-store';
import { apiFetch } from '@/lib/api';
import { formatDuration } from '@/lib/format';
import { useToast } from '@/components/providers/ToastProvider';
import { AddToPlaylistModal } from './AddToPlaylistModal';
import type { YouTubeSong } from '@/types';

export function SongCard({
  song,
  queue,
  contextType = 'discovery',
}: {
  song: YouTubeSong;
  queue?: YouTubeSong[];
  contextType?: string;
}) {
  const { currentSong, isPlaying, playSong, togglePlay } = usePlayerStore();
  const { user, likedTrackIds, toggleLikedTrackId } = useAuthStore();
  const { toast, notifyError } = useToast();
  const [playlistOpen, setPlaylistOpen] = useState(false);

  const isCurrent = currentSong?.videoId === song.videoId;
  const isLiked = likedTrackIds.includes(song.videoId);

  const handlePlay = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isCurrent) {
      togglePlay();
    } else {
      playSong(song, queue && queue.length ? queue : [song], { type: contextType });
    }
  };

  const handleLike = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      toast('Sign in to save Favorite Songs', 'info');
      return;
    }
    const wasLiked = isLiked;
    toggleLikedTrackId(song.videoId);
    try {
      const res = await apiFetch<{ liked: boolean }>(`/library/liked/${song.videoId}`, {
        method: 'POST',
        body: JSON.stringify({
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
          verifiedOfficial: song.verifiedOfficial,
        }),
      });
      toggleLikedTrackId(song.videoId, res.liked);
      toast(res.liked ? 'Saved to Favorite Songs' : 'Removed from Favorites', 'success');
    } catch (err) {
      toggleLikedTrackId(song.videoId, wasLiked);
      notifyError(err, wasLiked ? 'favorite_remove' : 'favorite_add');
    }
  };

  return (
    <>
      <div
        className={`group rounded-2xl p-3 transition duration-200 flex flex-col ${
          isCurrent
            ? 'bg-[#7C3AED]/15 shadow-[0_0_32px_-12px_rgba(168,85,247,0.65)]'
            : 'bg-white/[0.025] hover:bg-white/[0.055]'
        }`}
      >
        <div
          onClick={handlePlay}
          className="relative aspect-video rounded-xl overflow-hidden bg-[#0D0916] cursor-pointer mb-3"
        >
          <img
            src={song.thumbnailUrl}
            alt={song.title}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />

          {song.durationSec > 0 && (
            <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded-md bg-black/70 text-[10px] font-medium tabular-nums text-[#F7F4FF] leading-none">
              {formatDuration(song.durationSec)}
            </span>
          )}

          <button
            type="button"
            onClick={handlePlay}
            aria-label={isCurrent && isPlaying ? 'Pause' : 'Play'}
            className={`absolute bottom-2 right-2 w-10 h-10 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-white flex items-center justify-center tunify-btn-glow transition ${
              isCurrent
                ? 'opacity-100 translate-y-0'
                : 'opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0'
            }`}
          >
            {isCurrent && isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
        </div>

        <Link
          href={`/song/${song.videoId}`}
          className="text-sm font-semibold text-[#F7F4FF] hover:text-[#D8B4FE] truncate transition"
        >
          {song.title}
        </Link>

        <div className="flex items-center justify-between gap-2 mt-0.5">
          {song.channelId ? (
            <Link
              href={`/channel/${song.channelId}?name=${encodeURIComponent(song.artist)}`}
              className="text-xs text-[#A196B5] hover:text-[#F7F4FF] truncate transition"
            >
              {song.artist}
            </Link>
          ) : (
            <span className="text-xs text-[#A196B5] truncate">{song.artist}</span>
          )}
        </div>

        {song.recommendationReason && (
          <p className="text-[11px] text-[#A855F7]/90 truncate mt-1">
            {song.recommendationReason}
          </p>
        )}

        <div className="mt-2.5 pt-2 flex items-center justify-between">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleLike}
              title={isLiked ? 'Remove from Favorites' : 'Save to Favorites'}
              className={`p-1.5 rounded-lg inline-flex items-center justify-center transition ${
                isLiked ? 'text-[#A855F7]' : 'text-[#A196B5] hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (!user) {
                  toast('Sign in to add songs to playlists', 'info');
                  return;
                }
                setPlaylistOpen(true);
              }}
              title="Add to playlist"
              className="p-1.5 rounded-lg inline-flex items-center justify-center text-[#A196B5] hover:text-white hover:bg-white/[0.06] transition"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <a
            href={song.youtubeUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            title="Watch on YouTube"
            className="text-[11px] text-[#A196B5]/80 hover:text-[#D8B4FE] inline-flex items-center gap-1 leading-none transition"
          >
            <span>YouTube</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        </div>
      </div>

      {playlistOpen && <AddToPlaylistModal song={song} onClose={() => setPlaylistOpen(false)} />}
    </>
  );
}
