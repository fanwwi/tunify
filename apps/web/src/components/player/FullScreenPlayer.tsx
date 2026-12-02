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
            <div className="relative z-10 px-4 sm:px-6 pt-3 pb-2 flex items-center justify-between gap-2">
              <button
                onClick={closeFullScreen}
                aria-label="Minimize player"
                className="w-10 h-10 rounded-full flex items-center justify-center text-[#F7F4FF] hover:bg-white/10 transition shrink-0"
              >
                <ChevronDown className="w-6 h-6" />
              </button>

              <div className="flex items-center gap-1 p-1 rounded-full bg-white/[0.07] border border-white/10 backdrop-blur-md">
                <button
                  onClick={() => setFullScreenTab('player')}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition flex items-center gap-1.5 ${
                    fullScreenTab === 'player'
                      ? 'bg-[#7C3AED] text-[#F7F4FF]'
                      : 'text-[#A196B5] hover:text-white'
                  }`}
                >
                  <Tv className="w-3.5 h-3.5" /> Player
                </button>
                <button
                  onClick={() => setFullScreenTab('lyrics')}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition flex items-center gap-1.5 ${
                    fullScreenTab === 'lyrics'
                      ? 'bg-[#7C3AED] text-[#F7F4FF]'
                      : 'text-[#A196B5] hover:text-white'
                  }`}
                >
                  <Mic2 className="w-3.5 h-3.5" /> Lyrics
                </button>
              </div>

              <a
                href={currentSong.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/15 text-[11px] font-medium text-[#D8B4FE] inline-flex items-center gap-1 shrink-0 transition"
              >
                YouTube <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {/* Center Stage */}
            <div className="relative z-10 flex-1 flex flex-col justify-between px-5 sm:px-8 pb-6 pt-2 max-w-4xl w-full mx-auto min-h-0">
              {fullScreenTab === 'player' ? (
                /* Reserves exact unobstructed space for the docked YouTubePlayerHost theater frame */
                <div className="flex-1 flex flex-col items-center justify-end pb-4 min-h-[260px]">
                  <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-[#A196B5]">
                    <span className="px-2.5 py-1 rounded-full bg-[#171020] border border-white/10 text-[#D8B4FE]">
                      {currentSong.contentTypeLabel}
                    </span>
                    {currentSong.genre && (
                      <span className="px-2.5 py-1 rounded-full bg-[#171020] border border-white/10">
                        {currentSong.genre}
                      </span>
                    )}
                    {smartShuffleActive && (
                      <span className="px-2.5 py-1 rounded-full bg-[#7C3AED]/20 border border-[#7C3AED]/40 text-[#D8B4FE] inline-flex items-center gap-1">
                        <Sparkles className="w-3 h-3" /> Smart Shuffle
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex-1 min-h-0 flex flex-col max-w-2xl w-full mx-auto pt-24 sm:pt-4">
                  <LyricsPanel
                    videoId={currentSong.videoId}
                    title={currentSong.title}
                    artist={currentSong.artist}
                  />
                </div>
              )}

              {/* Bottom Controls */}
              <div className="pt-3 space-y-4 max-w-xl w-full mx-auto shrink-0">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/song/${currentSong.videoId}`}
                      onClick={closeFullScreen}
                      className="text-lg sm:text-xl font-bold text-[#F7F4FF] hover:text-[#D8B4FE] truncate block transition"
                    >
                      {currentSong.title}
                    </Link>
                    <p className="text-xs sm:text-sm text-[#A196B5] truncate mt-0.5">
                      {currentSong.artist} • {currentSong.channelTitle}
                    </p>
                    {currentSong.recommendationReason && (
                      <p className="text-[11px] text-[#A855F7] mt-0.5 truncate">
                        {currentSong.recommendationReason}
                      </p>
                    )}
                    {error && <p className="text-xs text-rose-400 mt-1">{error}</p>}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={handleLike}
                      aria-label="Favorite song"
                      className={`w-10 h-10 rounded-full flex items-center justify-center ${
                        isLiked ? 'text-[#A855F7]' : 'text-[#A196B5] hover:text-white'
                      }`}
                    >
                      <Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
                    </button>
                    <button
                      onClick={() => {
                        if (!user) {
                          toast('Sign in to add songs to playlists', 'info');
                          return;
                        }
                        setPlaylistModal(true);
                      }}
                      aria-label="Add to playlist"
                      className="w-10 h-10 rounded-full flex items-center justify-center text-[#A196B5] hover:text-white"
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
                <div className="flex items-center justify-between">
                  <button
                    onClick={toggleShuffle}
                    aria-label="Shuffle"
                    className={`w-10 h-10 rounded-full flex items-center justify-center ${
                      shuffle || smartShuffleActive
                        ? 'text-[#A855F7]'
                        : 'text-[#A196B5] hover:text-white'
                    }`}
                  >
                    <Shuffle className="w-5 h-5" />
                  </button>
                  <button
                    onClick={prevTrack}
                    aria-label="Previous"
                    className="w-11 h-11 rounded-full flex items-center justify-center text-[#F7F4FF] hover:bg-white/10"
                  >
                    <SkipBack className="w-6 h-6 fill-current" />
                  </button>
                  <button
                    onClick={togglePlay}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] flex items-center justify-center shadow-xl shadow-violet-500/40 transition active:scale-95"
                  >
                    {isBuffering ? (
                      <Loader2 className="w-6 h-6 animate-spin" />
                    ) : isPlaying ? (
                      <Pause className="w-6 h-6 fill-current" />
                    ) : (
                      <Play className="w-6 h-6 fill-current ml-0.5" />
                    )}
                  </button>
                  <button
                    onClick={() => nextTrack(true)}
                    aria-label="Next"
                    className="w-11 h-11 rounded-full flex items-center justify-center text-[#F7F4FF] hover:bg-white/10"
                  >
                    <SkipForward className="w-6 h-6 fill-current" />
                  </button>
                  <button
                    onClick={cycleRepeat}
                    aria-label="Repeat"
                    className={`w-10 h-10 rounded-full flex items-center justify-center ${
                      repeatMode !== 'off' ? 'text-[#A855F7]' : 'text-[#A196B5] hover:text-white'
                    }`}
                  >
                    {repeatMode === 'one' ? (
                      <Repeat1 className="w-5 h-5" />
                    ) : (
                      <Repeat className="w-5 h-5" />
                    )}
                  </button>
                </div>

                {/* Volume & Queue */}
                <div className="flex items-center justify-between gap-4">
                  <div className="hidden sm:flex items-center gap-2 flex-1 max-w-[170px]">
                    <button onClick={toggleMute} className="text-[#A196B5] hover:text-white">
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
                    onClick={() => {
                      closeFullScreen();
                      toggleQueueOpen(true);
                    }}
                    className="ml-auto px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/15 text-xs font-semibold text-[#F7F4FF] flex items-center gap-2"
                  >
                    <ListMusic className="w-4 h-4 text-[#A855F7]" /> Queue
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
