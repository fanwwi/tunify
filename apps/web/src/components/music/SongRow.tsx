'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Play,
  Pause,
  Heart,
  Plus,
  ListPlus,
  ExternalLink,
  Trash2,
} from 'lucide-react';
import { usePlayerStore } from '@/store/player-store';
import { useAuthStore } from '@/store/auth-store';
import { apiFetch } from '@/lib/api';
import { formatDuration } from '@/lib/format';
import { useToast } from '@/components/providers/ToastProvider';
import { AddToPlaylistModal } from './AddToPlaylistModal';
import type { YouTubeSong } from '@/types';

export function SongRow({
  song,
  index,
  queue,
  contextType = 'discovery',
  onRemove,
  showReason = false,
}: {
  song: YouTubeSong;
  index?: number;
  queue?: YouTubeSong[];
  contextType?: string;
  onRemove?: () => void;
  showReason?: boolean;
}) {
  const { currentSong, isPlaying, playSong, togglePlay, addToQueue } = usePlayerStore();
  const { user, likedTrackIds, toggleLikedTrackId } = useAuthStore();
  const { toast, notifyError } = useToast();
  const [playlistOpen, setPlaylistOpen] = useState(false);

  const isCurrent = currentSong?.videoId === song.videoId;
  const isLiked = likedTrackIds.includes(song.videoId);

  const handlePlay = () => {
    if (isCurrent) {
      togglePlay();
    } else {
      playSong(song, queue && queue.length ? queue : [song], { type: contextType });
    }
  };

  const handleLike = async (e: React.MouseEvent) => {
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
    } catch (err) {
      toggleLikedTrackId(song.videoId, wasLiked);
      notifyError(err, wasLiked ? 'favorite_remove' : 'favorite_add');
    }
  };

  return (
    <>
      <div
        onClick={handlePlay}
        className={`group flex items-center gap-2 min-[360px]:gap-3 px-2 min-[360px]:px-3 py-2 min-[360px]:py-2.5 rounded-xl cursor-pointer transition min-w-0 ${
          isCurrent
            ? 'bg-[#7C3AED]/18 shadow-[0_0_24px_-10px_rgba(168,85,247,0.7)]'
            : 'hover:bg-white/[0.045]'
        }`}
      >
        {typeof index === 'number' && (
          <div className="hidden min-[360px]:flex w-5 text-center text-xs tabular-nums text-[#A196B5] shrink-0 items-center justify-center">
            <span className="group-hover:hidden leading-none">{index + 1}</span>
            <span className="hidden group-hover:inline-flex items-center justify-center text-[#D8B4FE]">
              {isCurrent && isPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" />
              )}
            </span>
          </div>
        )}

        <div className="relative w-10 h-8 min-[360px]:w-12 min-[360px]:h-9 rounded-lg overflow-hidden shrink-0 bg-[#0D0916]">
          <img
            src={song.thumbnailUrl}
            alt={song.title}
            loading="lazy"
            className="w-full h-full object-cover"
          />
          <div
            className={`absolute inset-0 bg-black/50 flex items-center justify-center transition ${
              isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}
          >
            {isCurrent && isPlaying ? (
              <Pause className="w-3.5 h-3.5 text-white fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 text-white fill-current ml-0.5" />
            )}
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <Link
            href={`/song/${song.videoId}`}
            onClick={(e) => e.stopPropagation()}
            className={`block text-sm font-medium truncate hover:underline ${
              isCurrent ? 'text-[#D8B4FE]' : 'text-[#F7F4FF]'
            }`}
          >
            {song.title}
          </Link>
          <div className="flex items-center gap-2 text-xs text-[#A196B5] truncate mt-0.5">
            {song.channelId ? (
              <Link
                href={`/channel/${song.channelId}?name=${encodeURIComponent(song.artist)}`}
                onClick={(e) => e.stopPropagation()}
                className="hover:text-white truncate"
              >
                {song.artist}
              </Link>
            ) : (
              <span className="truncate">{song.artist}</span>
            )}
          </div>
          {showReason && song.recommendationReason && (
            <p className="text-[11px] text-[#A855F7]/90 truncate mt-0.5">
              {song.recommendationReason}
            </p>
          )}
        </div>

        <div
          className="flex items-center gap-1 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={handleLike}
            title="Favorite"
            className={`p-1.5 rounded-lg inline-flex items-center justify-center transition ${
              isLiked ? 'text-[#A855F7]' : 'text-[#A196B5] hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => {
              addToQueue(song);
              toast('Added to queue', 'success');
            }}
            title="Add to queue"
            className="hidden sm:inline-flex items-center justify-center p-1.5 rounded-lg text-[#A196B5] hover:text-white hover:bg-white/[0.06] transition"
          >
            <ListPlus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (!user) {
                toast('Sign in to add songs to playlists', 'info');
                return;
              }
              setPlaylistOpen(true);
            }}
            title="Add to playlist"
            className="p-1.5 rounded-lg inline-flex items-center justify-center text-[#A196B5] hover:text-white hover:bg-white/[0.06] transition"
          >
            <Plus className="w-4 h-4" />
          </button>
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              title="Remove"
              className="p-1.5 rounded-lg inline-flex items-center justify-center text-[#A196B5] hover:text-rose-400 hover:bg-white/[0.06] transition"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <a
            href={song.youtubeUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Watch on YouTube"
            className="hidden md:inline-flex items-center justify-center p-1.5 rounded-lg text-[#A196B5] hover:text-[#D8B4FE] hover:bg-white/[0.06] transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <span className="hidden min-[380px]:inline text-xs tabular-nums text-[#A196B5] w-10 text-right leading-none">
            {song.durationSec > 0 ? formatDuration(song.durationSec) : '--:--'}
          </span>
        </div>
      </div>

      {playlistOpen && <AddToPlaylistModal song={song} onClose={() => setPlaylistOpen(false)} />}
    </>
  );
}
