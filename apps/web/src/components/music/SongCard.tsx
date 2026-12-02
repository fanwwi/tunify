'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Play, Pause, Heart, Plus, BadgeCheck, ExternalLink } from 'lucide-react';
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
  const { toast } = useToast();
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
    } catch {
      toggleLikedTrackId(song.videoId);
    }
  };

  return (
    <>
      <div className="group rounded-2xl bg-[#171020] hover:bg-[#1E152B] border border-white/[0.06] hover:border-[#7C3AED]/40 p-3 transition flex flex-col">
        <div
          onClick={handlePlay}
          className="relative aspect-video rounded-xl overflow-hidden bg-[#090710] cursor-pointer mb-3"
        >
          <img
            src={song.thumbnailUrl}
            alt={song.title}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />

          {/* Duration pill */}
          {song.durationSec > 0 && (
            <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-medium tabular-nums text-[#F7F4FF]">
              {formatDuration(song.durationSec)}
            </span>
          )}

          {/* Content Type badge — ONLY says Official when verifiedOfficial is true */}
          <span
            className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[9px] font-semibold backdrop-blur-md inline-flex items-center gap-1 ${
              song.verifiedOfficial
                ? 'bg-[#7C3AED]/85 text-white'
                : 'bg-black/65 text-[#D8B4FE]'
            }`}
          >
            {song.verifiedOfficial && <BadgeCheck className="w-2.5 h-2.5" />}
            {song.contentTypeLabel}
          </span>

          {/* Play Button */}
          <button
            onClick={handlePlay}
            aria-label={isCurrent && isPlaying ? 'Pause' : 'Play'}
            className={`absolute bottom-2 right-2 w-10 h-10 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-white flex items-center justify-center shadow-lg shadow-violet-600/40 transition ${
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
          <p className="text-[10px] text-[#A855F7] truncate mt-1.5">
            {song.recommendationReason}
          </p>
        )}

        <div className="mt-2.5 pt-2 border-t border-white/[0.05] flex items-center justify-between">
          <div className="flex items-center gap-1">
            <button
              onClick={handleLike}
              title={isLiked ? 'Remove from Favorites' : 'Save to Favorites'}
              className={`p-1.5 rounded-lg transition ${
                isLiked ? 'text-[#A855F7]' : 'text-[#A196B5] hover:text-white hover:bg-white/5'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`} />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (!user) {
                  toast('Sign in to add songs to playlists', 'info');
                  return;
                }
                setPlaylistOpen(true);
              }}
              title="Add to playlist"
              className="p-1.5 rounded-lg text-[#A196B5] hover:text-white hover:bg-white/5 transition"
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
            className="text-[10px] text-[#A196B5] hover:text-[#D8B4FE] inline-flex items-center gap-1 transition"
          >
            YouTube <ExternalLink className="w-2.5 h-2.5" />
          </a>
        </div>
      </div>

      {playlistOpen && <AddToPlaylistModal song={song} onClose={() => setPlaylistOpen(false)} />}
    </>
  );
}
