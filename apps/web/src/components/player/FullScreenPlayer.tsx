'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Heart,
  ListMusic,
  Volume2,
  VolumeX,
  Loader2,
  ExternalLink,
  Plus,
  Mic2,
  Tv,
  Sparkles,
} from 'lucide-react';
import { usePlayerStore } from '@/store/player-store';
import { useAuthStore } from '@/store/auth-store';
import { apiFetch } from '@/lib/api';
import { formatDuration } from '@/lib/format';
import { useToast } from '@/components/providers/ToastProvider';
import { AddToPlaylistModal } from '@/components/music/AddToPlaylistModal';
import { LyricsPanel } from './LyricsPanel';

export function FullScreenPlayer() {
  const {
    currentSong,
    isPlaying,
    isBuffering,
    error,
    currentTime,
    duration,
    volume,
    muted,
    shuffle,
    repeatMode,
    smartShuffleActive,
    fullScreenOpen,
    fullScreenTab,
    closeFullScreen,
    setFullScreenTab,
    togglePlay,
    nextTrack,
    prevTrack,
    requestSeek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    toggleQueueOpen,
  } = usePlayerStore();

  const { user, likedTrackIds, toggleLikedTrackId } = useAuthStore();
  const { toast } = useToast();
  const [playlistModal, setPlaylistModal] = useState(false);

  if (!currentSong) return null;

  const isLiked = likedTrackIds.includes(currentSong.videoId);
  const totalDuration = duration || currentSong.durationSec || 1;

  const handleLike = async () => {
    if (!user) {
      toast('Sign in to save Favorite Songs', 'info');
      return;
    }
    toggleLikedTrackId(currentSong.videoId);
    try {
      const res = await apiFetch<{ liked: boolean }>(`/library/liked/${currentSong.videoId}`, {
        method: 'POST',
        body: JSON.stringify({
          title: currentSong.title,
          artist: currentSong.artist,
          channelId: currentSong.channelId,
          channelTitle: currentSong.channelTitle,
          thumbnailUrl: currentSong.thumbnailUrl,
          durationSec: currentSong.durationSec,
          genre: currentSong.genre || undefined,
          countryCode: currentSong.countryCode || undefined,
          language: currentSong.language || undefined,
          contentType: currentSong.contentType,
          verifiedOfficial: currentSong.verifiedOfficial,
        }),
      });
      toggleLikedTrackId(currentSong.videoId, res.liked);
    } catch {
      toggleLikedTrackId(currentSong.videoId);
      toast('Could not update favorites', 'error');
    }
  };

  return (
    <>
      <AnimatePresence>
        {fullScreenOpen && (
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 300 }}
            className="fixed inset-0 z-50 bg-[#090710] flex flex-col overflow-hidden pt-safe pb-safe"
          >
            {/* Dynamic blurred backdrop */}
            <div
              className="pointer-events-none absolute inset-0 opacity-20 blur-3xl scale-125"
              style={{
                backgroundImage: `url(${currentSong.thumbnailUrl})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#090710]/70 via-[#090710]/92 to-[#090710]" />

            {/* Top Header */}
            <div className="relative z-10 px-2.5 sm:px-6 pt-2.5 pb-2 flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={closeFullScreen}
                aria-label="Minimize player"
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-[#F7F4FF] hover:bg-white/10 transition shrink-0"
              >
                <ChevronDown className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>

              <div className="flex items-center gap-1 p-1 rounded-full bg-white/[0.06] backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => setFullScreenTab('player')}
                  className={`px-3 sm:px-4 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold leading-none transition inline-flex items-center ${
                    fullScreenTab === 'player'
                      ? 'bg-[#7C3AED] text-[#F7F4FF]'
                      : 'text-[#A196B5] hover:text-white'
                  }`}
                >
                  Player
                </button>
                <button
                  type="button"
                  onClick={() => setFullScreenTab('lyrics')}
                  className={`px-3 sm:px-4 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold leading-none transition inline-flex items-center ${
                    fullScreenTab === 'lyrics'
                      ? 'bg-[#7C3AED] text-[#F7F4FF]'
                      : 'text-[#A196B5] hover:text-white'
                  }`}
                >
                  Lyrics
                </button>
              </div>

              <a
                href={currentSong.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 sm:px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/12 text-[11px] font-medium leading-none text-[#D8B4FE] inline-flex items-center gap-1 shrink-0 transition"
              >
                <span className="hidden min-[380px]:inline">YouTube</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            </div>

            {/* Center Stage */}
            <div className="relative z-10 flex-1 flex flex-col justify-between px-3 min-[360px]:px-5 sm:px-8 pb-5 pt-2 max-w-4xl w-full mx-auto min-h-0">
              {fullScreenTab === 'player' ? (
                /* Reserves exact unobstructed space for the docked YouTubePlayerHost theater frame */
                <div className="flex-1 flex flex-col items-center justify-end pb-3 min-h-[200px] sm:min-h-[260px]">
                  <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-[#A196B5]">
                    <span className="px-2.5 py-1 rounded-full bg-white/[0.05] text-[#D8B4FE]">
                      {currentSong.contentTypeLabel}
                    </span>
                    {currentSong.genre && (
                      <span className="px-2.5 py-1 rounded-full bg-white/[0.05]">
                        {currentSong.genre}
                      </span>
                    )}
                    {smartShuffleActive && (
                      <span className="px-2.5 py-1 rounded-full bg-[#7C3AED]/20 text-[#D8B4FE]">
                        Smart Shuffle
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex-1 min-h-0 flex flex-col max-w-2xl w-full mx-auto pt-36 sm:pt-4">
                  <LyricsPanel
                    videoId={currentSong.videoId}
                    title={currentSong.title}
                    artist={currentSong.artist}
                  />
                </div>
              )}

              {/* Bottom Controls */}
              <div className="pt-2 space-y-3 sm:space-y-4 max-w-xl w-full mx-auto shrink-0">
                <div className="flex items-center justify-between gap-2 sm:gap-3">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/song/${currentSong.videoId}`}
                      onClick={closeFullScreen}
                      className="text-base sm:text-xl font-bold text-[#F7F4FF] hover:text-[#D8B4FE] truncate block transition"
                    >
                      {currentSong.title}
                    </Link>
                    <p className="text-xs sm:text-sm text-[#A196B5] truncate mt-0.5">
                      {currentSong.artist}
                    </p>
                    {error && <p className="text-xs text-rose-400 mt-1">{error}</p>}
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleLike}
                      aria-label="Favorite song"
                      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center ${
                        isLiked ? 'text-[#A855F7]' : 'text-[#A196B5] hover:text-white'
                      }`}
                    >
                      <Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!user) {
                          toast('Sign in to add songs to playlists', 'info');
                          return;
                        }
                        setPlaylistModal(true);
                      }}
                      aria-label="Add to playlist"
                      className="w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-[#A196B5] hover:text-white"
                    >
                      <Plus className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {/* Scrubber */}
                <div>
                  <input
                    type="range"
                    min={0}
                    max={totalDuration}
                    step={0.5}
                    value={Math.min(currentTime, totalDuration)}
                    onChange={(e) => requestSeek(parseFloat(e.target.value))}
                    aria-label="Seek position"
                    className="sonora-range w-full h-1.5"
                  />
                  <div className="flex justify-between text-[11px] tabular-nums text-[#A196B5] mt-1">
                    <span>{formatDuration(currentTime)}</span>
                    <span>{formatDuration(totalDuration)}</span>
                  </div>
                </div>

                {/* Transport */}
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={toggleShuffle}
                    aria-label="Shuffle"
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center ${
                      shuffle || smartShuffleActive
                        ? 'text-[#A855F7]'
                        : 'text-[#A196B5] hover:text-white'
                    }`}
                  >
                    <Shuffle className="w-4 h-4 sm:w-5 sm:h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={prevTrack}
                    aria-label="Previous"
                    className="w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center text-[#F7F4FF] hover:bg-white/10"
                  >
                    <SkipBack className="w-5 h-5 sm:w-6 sm:h-6 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    className="w-12 h-12 min-[360px]:w-14 min-[360px]:h-14 sm:w-16 sm:h-16 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] flex items-center justify-center tunify-btn-glow transition active:scale-95"
                  >
                    {isBuffering && isPlaying ? (
                      <Loader2 className="w-5 h-5 sm:w-6 sm:h-6 animate-spin" />
                    ) : isPlaying ? (
                      <Pause className="w-5 h-5 sm:w-6 sm:h-6 fill-current" />
                    ) : (
                      <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => nextTrack(true)}
                    aria-label="Next"
                    className="w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center text-[#F7F4FF] hover:bg-white/10"
                  >
                    <SkipForward className="w-5 h-5 sm:w-6 sm:h-6 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={cycleRepeat}
                    aria-label="Repeat"
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center ${
                      repeatMode !== 'off' ? 'text-[#A855F7]' : 'text-[#A196B5] hover:text-white'
                    }`}
                  >
                    {repeatMode === 'one' ? (
                      <Repeat1 className="w-4 h-4 sm:w-5 sm:h-5" />
                    ) : (
                      <Repeat className="w-4 h-4 sm:w-5 sm:h-5" />
                    )}
                  </button>
                </div>

                {/* Volume & Queue */}
                <div className="flex items-center justify-between gap-4">
                  <div className="hidden sm:flex items-center gap-2 flex-1 max-w-[170px]">
                    <button type="button" onClick={toggleMute} className="text-[#A196B5] hover:text-white">
                      {muted || volume === 0 ? (
                        <VolumeX className="w-4 h-4" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={muted ? 0 : volume}
                      onChange={(e) => setVolume(parseFloat(e.target.value))}
                      className="sonora-range flex-1"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      closeFullScreen();
                      toggleQueueOpen(true);
                    }}
                    className="ml-auto px-4 py-2 rounded-full bg-white/[0.07] hover:bg-white/12 text-xs font-medium leading-none text-[#F7F4FF] inline-flex items-center gap-2"
                  >
                    <ListMusic className="w-4 h-4 text-[#A855F7] shrink-0" />
                    <span>Queue</span>
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {playlistModal && (
        <AddToPlaylistModal song={currentSong} onClose={() => setPlaylistModal(false)} />
      )}
    </>
  );
}
