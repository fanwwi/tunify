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
  BadgeCheck,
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
  const { toast } = useToast();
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
    } catch {
      toggleLikedTrackId(song.videoId);
    }
  };

  return (
    <>
      <div
        onClick={handlePlay}
        className={`group flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition ${
          isCurrent
            ? 'bg-[#7C3AED]/18 border border-[#7C3AED]/35'
            : 'hover:bg-white/[0.04] border border-transparent'
        }`}
      >
        {typeof index === 'number' && (
          <div className="w-6 text-center text-xs tabular-nums text-[#A196B5] shrink-0">
            <span className="group-hover:hidden">{index + 1}</span>
            <span className="hidden group-hover:inline-flex items-center justify-center text-[#D8B4FE]">
              {isCurrent && isPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" />
              )}
            </span>
          </div>
        )}

        <div className="relative w-12 h-9 rounded-lg overflow-hidden shrink-0 bg-[#090710] border border-white/10">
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
          <div className="flex items-center gap-1.5">
            <Link
              href={`/song/${song.videoId}`}
              onClick={(e) => e.stopPropagation()}
              className={`text-sm font-medium truncate hover:underline ${
                isCurrent ? 'text-[#D8B4FE]' : 'text-[#F7F4FF]'
              }`}
            >
              {song.title}
            </Link>
            {song.verifiedOfficial && (
              <BadgeCheck className="w-3.5 h-3.5 text-[#A855F7] shrink-0" />
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-[#A196B5] truncate">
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
            <span className="hidden sm:inline text-[10px] px-1.5 py-0.5 rounded bg-white/[0.05] text-[#D8B4FE]/80 shrink-0">
              {song.contentTypeLabel}
            </span>
          </div>
          {showReason && song.recommendationReason && (
            <p className="text-[10px] text-[#A855F7] truncate mt-0.5">
              {song.recommendationReason}
            </p>
          )}
        </div>

        <div
          className="flex items-center gap-1 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={handleLike}
            title="Favorite"
            className={`p-1.5 rounded-lg transition ${
              isLiked ? 'text-[#A855F7]' : 'text-[#A196B5] hover:text-white hover:bg-white/5'
            }`}
          >
            <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
          </button>
          <button
            onClick={() => {
              addToQueue(song);
              toast('Added to queue', 'success');
            }}
            title="Add to queue"
            className="hidden sm:inline-flex p-1.5 rounded-lg text-[#A196B5] hover:text-white hover:bg-white/5 transition"
          >
            <ListPlus className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              if (!user) {
                toast('Sign in to add songs to playlists', 'info');
                return;
              }
              setPlaylistOpen(true);
            }}
            title="Add to playlist"
            className="p-1.5 rounded-lg text-[#A196B5] hover:text-white hover:bg-white/5 transition"
          >
            <Plus className="w-4 h-4" />
          </button>
          {onRemove && (
            <button
              onClick={onRemove}
              title="Remove"
              className="p-1.5 rounded-lg text-[#A196B5] hover:text-rose-400 hover:bg-white/5 transition"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <a
            href={song.youtubeUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Watch on YouTube"
            className="hidden md:inline-flex p-1.5 rounded-lg text-[#A196B5] hover:text-[#D8B4FE] hover:bg-white/5 transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <span className="text-xs tabular-nums text-[#A196B5] w-11 text-right">
            {song.durationSec > 0 ? formatDuration(song.durationSec) : '--:--'}
          </span>
        </div>
      </div>

      {playlistOpen && <AddToPlaylistModal song={song} onClose={() => setPlaylistOpen(false)} />}
    </>
  );
}
