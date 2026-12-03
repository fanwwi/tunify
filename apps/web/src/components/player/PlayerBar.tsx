'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Volume2,
  Volume1,
  VolumeX,
  Heart,
  ListMusic,
  Loader2,
  AlertTriangle,
  Maximize2,
  Mic2,
  Sparkles,
  ThumbsDown,
  X,
} from 'lucide-react';
import { usePlayerStore } from '@/store/player-store';
import { useAuthStore } from '@/store/auth-store';
import { apiFetch } from '@/lib/api';
import { formatDuration } from '@/lib/format';
import { useToast } from '@/components/providers/ToastProvider';
import { FullScreenPlayer } from './FullScreenPlayer';
import { LyricsPanel } from './LyricsPanel';
import { YouTubePlayerHost } from './YouTubePlayerHost';
import { FrequencyVisualizer } from '@/components/brand/TunifyBrand';

export function PlayerBar() {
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
    smartShuffleMode,
    queueOpen,
    lyricsOpen,
    togglePlay,
    nextTrack,
    prevTrack,
    requestSeek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    toggleQueueOpen,
    toggleLyricsOpen,
    openFullScreen,
    startSmartShuffle,
    dismissCurrentRecommendation,
  } = usePlayerStore();

  const { user, likedTrackIds, toggleLikedTrackId } = useAuthStore();
  const { toast } = useToast();
  const [startingSmart, setStartingSmart] = useState(false);

  const handleQuickSmartShuffle = async () => {
    setStartingSmart(true);
    const res = await startSmartShuffle(smartShuffleMode || 'my_taste');
    setStartingSmart(false);
    if (!res.ok && res.warning) {
      toast(res.warning, 'info');
    } else {
      toast('Smart Shuffle started!', 'success');
    }
  };

  if (!currentSong) {
    return (
      <div className="hidden md:flex fixed bottom-0 left-0 right-0 z-40 h-20 bg-[#120C1C]/90 backdrop-blur-2xl px-6 items-center justify-between text-xs text-[#A196B5] shadow-[0_-12px_40px_-20px_rgba(124,58,237,0.35)]">
        <div className="flex items-center gap-3">
          <FrequencyVisualizer playing={false} bars={4} height={14} />
          <div>
            <p className="text-[#F7F4FF] font-semibold text-sm leading-tight">TUNIFY</p>
            <p className="text-xs text-[#A196B5] mt-0.5">
              Pick any track or launch Smart Shuffle
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleQuickSmartShuffle}
            disabled={startingSmart}
            className="px-4 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-xs font-semibold leading-none transition inline-flex items-center gap-2 tunify-btn-glow"
          >
            {startingSmart ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Shuffle className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>Smart Shuffle</span>
          </button>
          <button
            type="button"
            onClick={() => toggleQueueOpen()}
            className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] text-[#F7F4FF] text-xs font-medium leading-none transition inline-flex items-center gap-2"
          >
            <ListMusic className="w-3.5 h-3.5 shrink-0" />
            <span>Queue</span>
          </button>
        </div>
      </div>
    );
  }

  const isLiked = likedTrackIds.includes(currentSong.videoId);
  const totalDuration = duration || currentSong.durationSec || 1;
  const progressPct = Math.min(100, (currentTime / totalDuration) * 100);

  const handleLike = async (e: React.MouseEvent) => {
    e.stopPropagation();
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
      toast(res.liked ? 'Added to Favorite Songs' : 'Removed from Favorite Songs', 'success');
    } catch {
      toggleLikedTrackId(currentSong.videoId);
      toast('Could not update favorites', 'error');
    }
  };

  return (
    <>
      {/* Persistent Official Visible YouTube IFrame Player */}
      <YouTubePlayerHost />

      {/* Fullscreen Theater & Lyrics Overlay */}
      <FullScreenPlayer />

      {/* Desktop Right-Side Synchronized Lyrics Drawer */}
      <AnimatePresence>
        {lyricsOpen && (
          <motion.aside
            initial={{ x: 380, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 380, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 260 }}
            className="hidden md:flex fixed top-0 right-0 bottom-20 z-30 w-96 bg-[#110A1E]/95 border-l border-white/[0.08] backdrop-blur-2xl flex-col p-5 overflow-hidden shadow-[-20px_0_60px_-24px_rgba(168,85,247,0.45)]"
          >
            {/* Subtle ambient cover-art glow inside lyrics drawer */}
            <div
              className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full blur-[95px] opacity-30"
              style={{
                background:
                  'radial-gradient(circle, rgba(168,85,247,0.75) 0%, rgba(236,72,153,0.3) 55%, transparent 78%)',
              }}
            />
            <div className="relative z-10 flex items-center justify-between mb-3">
              <div className="min-w-0">
                <h2 className="font-bold text-sm text-[#F7F4FF] flex items-center gap-1.5">
                  <Mic2 className="w-3.5 h-3.5 text-[#C084FC]" />
                  <span>Live Lyrics</span>
                </h2>
                <p className="text-xs text-[#A196B5] truncate max-w-[260px]">
                  {currentSong.title} — {currentSong.artist}
                </p>
              </div>
              <button
                onClick={() => toggleLyricsOpen(false)}
                className="p-1.5 rounded-lg text-[#A196B5] hover:text-white hover:bg-white/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative z-10 flex-1 min-h-0 flex flex-col">
              <LyricsPanel
                videoId={currentSong.videoId}
                title={currentSong.title}
                artist={currentSong.artist}
                variant="compact"
                onExpandFullScreen={() => {
                  toggleLyricsOpen(false);
                  openFullScreen('lyrics');
                }}
              />
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* MOBILE COMPACT FLOATING MINI-PLAYER (< md, fits cleanly at 300px) */}
      <div className="md:hidden fixed left-2 right-2 bottom-[calc(60px+env(safe-area-inset-bottom))] z-40">
        <div
          onClick={() => openFullScreen('player')}
          className="relative rounded-2xl bg-[#140E20]/95 backdrop-blur-2xl shadow-[0_12px_36px_rgba(9,7,16,0.9)] overflow-hidden cursor-pointer active:scale-[0.99] transition"
        >
          <div className="h-[2.5px] w-full bg-white/10">
            <div
              className="h-full bg-[#A855F7] transition-all duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="px-2 min-[360px]:px-2.5 py-1.5 min-[360px]:py-2 flex items-center justify-between gap-1.5 min-[360px]:gap-2">
            <div className="flex items-center gap-2 min-[360px]:gap-2.5 min-w-0 flex-1">
              <div className="relative w-9 h-9 min-[360px]:w-11 min-[360px]:h-11 rounded-xl overflow-hidden shrink-0">
                <img
                  src={currentSong.thumbnailUrl}
                  alt={currentSong.title}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#F7F4FF] truncate leading-tight">
                  {currentSong.title}
                </p>
                <p className="text-[11px] text-[#A196B5] truncate mt-0.5">
                  {currentSong.artist}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => openFullScreen('lyrics')}
                aria-label="Open lyrics"
                className="w-8 h-8 min-[360px]:w-9 min-[360px]:h-9 rounded-full flex items-center justify-center text-[#A196B5] hover:text-[#A855F7]"
              >
                <Mic2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleLike}
                aria-label={isLiked ? 'Remove from favorites' : 'Add to favorites'}
                className={`w-8 h-8 min-[360px]:w-9 min-[360px]:h-9 rounded-full flex items-center justify-center ${
                  isLiked ? 'text-[#A855F7]' : 'text-[#A196B5]'
                }`}
              >
                <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
              </button>
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="w-9 h-9 min-[360px]:w-10 min-[360px]:h-10 rounded-full bg-[#7C3AED] text-[#F7F4FF] flex items-center justify-center tunify-btn-glow"
              >
                {isBuffering && isPlaying ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* DESKTOP PERSISTENT PLAYER BAR (md+) */}
      <footer className="hidden md:block fixed bottom-0 left-0 right-0 z-40 bg-[#120C1C]/92 backdrop-blur-2xl shadow-[0_-12px_40px_-18px_rgba(124,58,237,0.4)]">
        <div className="h-[84px] px-6 flex items-center justify-between gap-4">
          {/* Left: Song Info */}
          <div className="flex items-center gap-3 min-w-0 w-[30%]">
            <button
              type="button"
              onClick={() => openFullScreen('player')}
              title="Expand theater & lyrics view"
              className="relative group w-13 h-13 rounded-xl overflow-hidden shrink-0 shadow-[0_0_20px_-6px_rgba(168,85,247,0.5)]"
            >
              <img
                src={currentSong.thumbnailUrl}
                alt={currentSong.title}
                className="w-full h-full object-cover"
              />
              <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                <Maximize2 className="w-4 h-4 text-white" />
              </span>
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <Link
                  href={`/song/${currentSong.videoId}`}
                  className="text-sm font-medium text-[#F7F4FF] hover:text-[#D8B4FE] truncate transition"
                >
                  {currentSong.title}
                </Link>
                {currentSong.verifiedOfficial && (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 bg-[#7C3AED]/25 text-[#D8B4FE]">
                    OFFICIAL
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {currentSong.channelId ? (
                  <Link
                    href={`/channel/${currentSong.channelId}?name=${encodeURIComponent(currentSong.artist)}`}
                    className="text-xs text-[#A196B5] hover:text-[#F7F4FF] truncate transition"
                  >
                    {currentSong.artist}
                  </Link>
                ) : (
                  <span className="text-xs text-[#A196B5] truncate">{currentSong.artist}</span>
                )}
                {error && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-rose-400 truncate">
                    <AlertTriangle className="w-3 h-3 shrink-0" /> {error}
                  </span>
                )}
              </div>
              {currentSong.recommendationReason && !error && (
                <p className="text-[10px] text-[#A855F7] truncate mt-0.5">
                  {currentSong.recommendationReason}
                </p>
              )}
            </div>

            <div className="flex items-center shrink-0">
              <button
                onClick={handleLike}
                aria-label={isLiked ? 'Unlike song' : 'Like song'}
                className={`p-2 rounded-full transition ${
                  isLiked ? 'text-[#A855F7] hover:text-[#D8B4FE]' : 'text-[#A196B5] hover:text-white'
                }`}
              >
                <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
              </button>
              {smartShuffleActive && (
                <button
                  onClick={() => {
                    dismissCurrentRecommendation();
                    toast('Skipping — Smart Shuffle will adjust your mix', 'info');
                  }}
                  title="Not my vibe (adjust Smart Shuffle)"
                  className="p-2 rounded-full text-[#A196B5] hover:text-rose-400 transition"
                >
                  <ThumbsDown className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Center: Transport + Scrubber */}
          <div className="flex flex-col items-center justify-center flex-1 max-w-xl">
            <div className="flex items-center gap-5">
              <button
                onClick={toggleShuffle}
                aria-label="Toggle shuffle"
                className={`p-1.5 rounded-full transition ${
                  shuffle || smartShuffleActive
                    ? 'text-[#A855F7]'
                    : 'text-[#A196B5] hover:text-white'
                }`}
              >
                <Shuffle className="w-4 h-4" />
              </button>
              <button
                onClick={prevTrack}
                aria-label="Previous song"
                className="p-1.5 text-[#F7F4FF]/80 hover:text-white transition"
              >
                <SkipBack className="w-5 h-5 fill-current" />
              </button>
              <button
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="w-10 h-10 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] flex items-center justify-center transition shadow-lg shadow-violet-500/30"
              >
                {isBuffering && isPlaying ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>
              <button
                onClick={() => nextTrack(true)}
                aria-label="Next song"
                className="p-1.5 text-[#F7F4FF]/80 hover:text-white transition"
              >
                <SkipForward className="w-5 h-5 fill-current" />
              </button>
              <button
                onClick={cycleRepeat}
                aria-label="Cycle repeat mode"
                className={`p-1.5 rounded-full transition ${
                  repeatMode !== 'off' ? 'text-[#A855F7]' : 'text-[#A196B5] hover:text-white'
                }`}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="w-4 h-4" />
                ) : (
                  <Repeat className="w-4 h-4" />
                )}
              </button>
            </div>

            <div className="flex items-center gap-2.5 w-full mt-1.5">
              <span className="text-[11px] tabular-nums text-[#A196B5] w-10 text-right">
                {formatDuration(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={totalDuration}
                step={0.5}
                value={Math.min(currentTime, totalDuration)}
                onChange={(e) => requestSeek(parseFloat(e.target.value))}
                aria-label="Seek position"
                className="sonora-range flex-1 h-1"
              />
              <span className="text-[11px] tabular-nums text-[#A196B5] w-10">
                {formatDuration(totalDuration)}
              </span>
            </div>
          </div>

          {/* Right: Lyrics, Fullscreen, Queue, Volume */}
          <div className="flex items-center justify-end gap-1.5 lg:gap-2 w-[30%]">
            <button
              onClick={() => toggleLyricsOpen()}
              title="Lyrics"
              aria-label="Toggle lyrics panel"
              className={`p-2 rounded-lg transition ${
                lyricsOpen
                  ? 'bg-[#7C3AED]/20 text-[#A855F7]'
                  : 'text-[#A196B5] hover:text-white hover:bg-white/5'
              }`}
            >
              <Mic2 className="w-4 h-4" />
            </button>

            <button
              onClick={() => openFullScreen('player')}
              title="Expand Theater Mode"
              aria-label="Expand theater mode"
              className="p-2 rounded-lg text-[#A196B5] hover:text-white hover:bg-white/5 transition"
            >
              <Maximize2 className="w-4 h-4" />
            </button>

            <button
              onClick={() => toggleQueueOpen()}
              aria-label="Toggle queue drawer"
              className={`p-2 rounded-lg transition ${
                queueOpen
                  ? 'bg-[#7C3AED]/20 text-[#A855F7]'
                  : 'text-[#A196B5] hover:text-white hover:bg-white/5'
              }`}
            >
              <ListMusic className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1.5 w-24 lg:w-28 ml-1">
              <button
                onClick={toggleMute}
                aria-label={muted ? 'Unmute' : 'Mute'}
                className="text-[#A196B5] hover:text-white transition"
              >
                {muted || volume === 0 ? (
                  <VolumeX className="w-4 h-4" />
                ) : volume < 0.5 ? (
                  <Volume1 className="w-4 h-4" />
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
                aria-label="Volume"
                className="sonora-range flex-1 h-1"
              />
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}
