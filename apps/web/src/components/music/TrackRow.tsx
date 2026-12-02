'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Play,
  Pause,
  Heart,
  ListPlus,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Radio,
  Video,
  Mic2,
} from 'lucide-react';
import { usePlayerStore } from '@/store/player-store';
import { useAuthStore } from '@/store/auth-store';
import { apiFetch } from '@/lib/api';
import { formatCompactNumber, formatDuration, getFallbackGradient } from '@/lib/format';
import { useToast } from '@/components/providers/ToastProvider';
import { AddToPlaylistModal } from './AddToPlaylistModal';
import { FrequencyVisualizer } from '@/components/brand/TunifyBrand';
import type { Track } from '@/types';

interface TrackRowProps {
  track: Track;
  index: number;
  queue: Track[];
  context?: { type?: string; id?: string };
  showAlbum?: boolean;
  showPlays?: boolean;
  showReason?: boolean;
  onRemove?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

export function TrackRow({
  track,
  index,
  queue,
  context,
  showAlbum = true,
  showPlays = true,
  showReason = false,
  onRemove,
  onMoveUp,
  onMoveDown,
}: TrackRowProps) {
  const { currentTrack, isPlaying, playTrack, togglePlay, addToQueue, openFullScreen } =
    usePlayerStore();
  const { user, likedTrackIds, toggleLikedTrackId } = useAuthStore();
  const { toast } = useToast();
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);

  const isCurrent = currentTrack?.id === track.id;
  const isLiked = likedTrackIds.includes(track.id);

  const handlePlay = () => {
    if (isCurrent) {
      togglePlay();
    } else {
      playTrack(track, queue, context);
    }
  };

  const handleLike = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) {
      toast('Sign in to like songs', 'info');
      return;
    }
    toggleLikedTrackId(track.id);
    try {
      const res = await apiFetch<{ liked: boolean }>(`/library/liked/${track.id}`, {
        method: 'POST',
      });
      toggleLikedTrackId(track.id, res.liked);
    } catch {
      toggleLikedTrackId(track.id);
      toast('Failed to update liked songs', 'error');
    }
  };

  return (
    <>
      <div
        onDoubleClick={handlePlay}
        className={`group grid grid-cols-[32px_1fr_auto] ${
          showAlbum ? 'md:grid-cols-[36px_minmax(220px,2fr)_minmax(140px,1fr)_90px_auto]' : 'md:grid-cols-[36px_1fr_90px_auto]'
        } items-center gap-3 px-3 py-2.5 rounded-xl transition ${
          isCurrent
            ? 'bg-[#7C3AED]/10 border border-[#A855F7]/20'
            : 'hover:bg-white/[0.04] border border-transparent'
        }`}
      >
        {/* Index / Play button */}
        <button
          onClick={handlePlay}
          className="w-8 h-8 flex items-center justify-center text-xs text-[#A196B5] hover:text-white"
          aria-label={isCurrent && isPlaying ? 'Pause' : `Play ${track.title}`}
        >
          {isCurrent && isPlaying ? (
            <FrequencyVisualizer playing bars={4} height={14} />
          ) : (
            <>
              <span className="group-hover:hidden tabular-nums">
                {isCurrent ? <Play className="w-3.5 h-3.5 text-[#A855F7] fill-current" /> : index + 1}
              </span>
              <span className="hidden group-hover:inline-flex">
                {isCurrent && isPlaying ? (
                  <Pause className="w-3.5 h-3.5 text-[#A855F7] fill-current" />
                ) : (
                  <Play className="w-3.5 h-3.5 text-[#F7F4FF] fill-current" />
                )}
              </span>
            </>
          )}
        </button>

        {/* Cover + Title + Artist */}
        <div className="flex items-center gap-3 min-w-0">
          <div
            onClick={handlePlay}
            className="w-10 h-10 rounded-lg overflow-hidden shrink-0 cursor-pointer border border-white/[0.07]"
          >
            {track.coverUrl ? (
              <img src={track.coverUrl} alt={track.title} className="w-full h-full object-cover" />
            ) : (
              <div
                className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(track.id)} flex items-center justify-center text-[10px] font-bold`}
              >
                {track.title.slice(0, 2).toUpperCase()}
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <button
                onClick={handlePlay}
                className={`text-sm font-medium truncate text-left hover:underline ${
                  isCurrent ? 'text-[#A855F7]' : 'text-[#F7F4FF]'
                }`}
              >
                {track.title}
              </button>
              {track.explicit && (
                <span className="px-1 py-0.5 text-[9px] font-bold rounded bg-white/10 text-[#A196B5] shrink-0">
                  E
                </span>
              )}
              {(track.playbackAvailability === 'FULL_TRACK' ||
                track.playbackAvailability === 'FULL_STREAM') && (
                <span className="hidden sm:inline px-1.5 py-0.5 text-[9px] font-bold rounded bg-emerald-500/15 text-emerald-300 shrink-0">
                  FULL
                </span>
              )}
              {track.playbackAvailability === 'PREVIEW_ONLY' && (
                <span
                  title="Official 30-second preview from Apple iTunes Catalog"
                  className="hidden sm:inline px-1.5 py-0.5 text-[9px] font-semibold rounded bg-[#7C3AED]/15 text-[#D8B4FE] shrink-0"
                >
                  30s Preview
                </span>
              )}
              {track.hasLyrics && (
                <span title="Synchronized lyrics available" className="hidden md:inline text-[#A855F7] shrink-0">
                  <Mic2 className="w-3 h-3" />
                </span>
              )}
              {track.videoId && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    playTrack(track, queue, context);
                    openFullScreen('video');
                  }}
                  title="Watch official music video"
                  className="hidden md:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 text-[9px] font-semibold hover:bg-rose-500/25 shrink-0"
                >
                  <Video className="w-2.5 h-2.5" /> Video
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-[#A196B5] truncate">
              <Link href={`/artists/${track.artist.id}`} className="hover:text-[#F7F4FF] truncate transition">
                {track.artist.name}
              </Link>
              {showReason && track.recommendationReason && (
                <span className="hidden sm:inline text-[11px] text-[#A855F7]/80 truncate">
                  • {track.recommendationReason}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Album */}
        {showAlbum && (
          <div className="hidden md:block min-w-0">
            {track.album ? (
              <Link
                href={`/albums/${track.album.id}`}
                className="text-xs text-[#A196B5] hover:text-[#F7F4FF] truncate block transition"
              >
                {track.album.title}
              </Link>
            ) : (
              <span className="text-xs text-[#A196B5]/50">Single</span>
            )}
          </div>
        )}

        {/* Play count */}
        {showPlays && (
          <span className="hidden md:block text-xs text-[#A196B5] tabular-nums text-right">
            {formatCompactNumber(track.playCount)}
          </span>
        )}

        {/* Actions + Duration */}
        <div className="flex items-center gap-1.5 justify-end">
          <button
            onClick={handleLike}
            title={isLiked ? 'Remove from Liked Songs' : 'Like song'}
            className={`p-1.5 rounded-lg transition ${
              isLiked
                ? 'text-[#A855F7]'
                : 'text-[#A196B5] opacity-60 group-hover:opacity-100 hover:text-white'
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`} />
          </button>

          <button
            onClick={async () => {
              try {
                const radio = await apiFetch<{ title: string; tracks: Track[] }>(
                  `/recommendations/radio/track/${track.id}`,
                );
                if (radio.tracks[0]) {
                  playTrack(radio.tracks[0], radio.tracks, { type: 'radio', id: track.id });
                  toast(`Started ${radio.title}`, 'success');
                }
              } catch {
                toast('Could not start song radio', 'error');
              }
            }}
            title="Start Song Radio"
            className="hidden lg:inline-flex p-1.5 rounded-lg text-[#A196B5] opacity-0 group-hover:opacity-100 hover:text-[#A855F7] transition"
          >
            <Radio className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => {
              addToQueue(track);
              toast(`Added "${track.title}" to queue`, 'success');
            }}
            title="Add to queue"
            className="hidden sm:inline-flex p-1.5 rounded-lg text-[#A196B5] opacity-0 group-hover:opacity-100 hover:text-white transition"
          >
            <ListPlus className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => {
              if (!user) {
                toast('Sign in to add tracks to playlists', 'info');
                return;
              }
              setPlaylistModalOpen(true);
            }}
            title="Add to playlist"
            className="hidden sm:inline-flex p-1.5 rounded-lg text-[#A196B5] opacity-0 group-hover:opacity-100 hover:text-white transition"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          {onMoveUp && (
            <button
              onClick={onMoveUp}
              title="Move up"
              className="p-1 text-[#A196B5] hover:text-white opacity-0 group-hover:opacity-100 transition"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          )}
          {onMoveDown && (
            <button
              onClick={onMoveDown}
              title="Move down"
              className="p-1 text-[#A196B5] hover:text-white opacity-0 group-hover:opacity-100 transition"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          )}
          {onRemove && (
            <button
              onClick={onRemove}
              title="Remove from playlist"
              className="p-1 text-[#A196B5] hover:text-rose-400 opacity-0 group-hover:opacity-100 transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          <span className="text-xs text-[#A196B5] tabular-nums w-10 text-right">
            {formatDuration(track.duration)}
          </span>
        </div>
      </div>

      {playlistModalOpen && (
        <AddToPlaylistModal track={track} onClose={() => setPlaylistModalOpen(false)} />
      )}
    </>
  );
}
