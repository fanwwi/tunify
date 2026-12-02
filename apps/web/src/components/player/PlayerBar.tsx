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
  Info,
  Maximize2,
  ExternalLink,
  Mic2,
  Video,
  X,
} from 'lucide-react';
import { usePlayerStore } from '@/store/player-store';
import { useAuthStore } from '@/store/auth-store';
import { apiFetch } from '@/lib/api';
import { formatDuration, getFallbackGradient } from '@/lib/format';
import { useToast } from '@/components/providers/ToastProvider';
import { FullScreenPlayer } from './FullScreenPlayer';
import { LyricsPanel } from './LyricsPanel';
import { FrequencyVisualizer } from '@/components/brand/TunifyBrand';

export function PlayerBar() {
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    error,
    currentTime,
    duration,
    volume,
    muted,
    shuffle,
    repeatMode,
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
  } = usePlayerStore();

  const { user, likedTrackIds, toggleLikedTrackId } = useAuthStore();
  const { toast } = useToast();
  const [showLicense, setShowLicense] = useState(false);

  if (!currentTrack) {
    return (
      <div className="hidden md:flex fixed bottom-0 left-0 right-0 z-40 h-20 bg-[#171020]/95 border-t border-white/[0.07] backdrop-blur-2xl px-6 items-center justify-between text-xs text-[#A196B5]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#1E162A] border border-white/[0.06] flex items-center justify-center">
            <ListMusic className="w-4 h-4 text-[#A855F7]" />
          </div>
          <div>
            <div className="text-[#F7F4FF] font-medium text-sm flex items-center gap-2">
              <span>TUNIFY Audio Engine</span> <FrequencyVisualizer playing={false} bars={4} height={12} />
            </div>
            <p className="text-xs text-[#A196B5]">
              Feel the frequency • Full-length streaming, synced lyrics &amp; official video mode
            </p>
          </div>
        </div>
        <button
          onClick={() => toggleQueueOpen()}
          className="px-3.5 py-2 rounded-lg bg-[#1E162A] hover:bg-white/10 text-[#F7F4FF] text-xs font-medium transition flex items-center gap-1.5"
        >
          <ListMusic className="w-3.5 h-3.5" /> Queue
        </button>
      </div>
    );
  }

  const isLiked = likedTrackIds.includes(currentTrack.id);
  const totalDuration = duration || currentTrack.duration || 1;
  const progressPct = Math.min(100, (currentTime / totalDuration) * 100);
  const isFullTrack =
    currentTrack.playbackAvailability === 'FULL_TRACK' ||
    currentTrack.playbackAvailability === 'FULL_STREAM';
  const isPreview = currentTrack.playbackAvailability === 'PREVIEW_ONLY';
  const externalLink =
    currentTrack.externalUrls?.appleMusic ||
    currentTrack.externalUrls?.spotify ||
    currentTrack.externalUrls?.spotifySearch ||
    currentTrack.externalUrls?.audius;

  const handleLike = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) {
      toast('Sign in to save liked songs', 'info');
      return;
    }
    toggleLikedTrackId(currentTrack.id);
    try {
      const res = await apiFetch<{ liked: boolean }>(`/library/liked/${currentTrack.id}`, {
        method: 'POST',
      });
      toggleLikedTrackId(currentTrack.id, res.liked);
      toast(res.liked ? 'Added to Liked Songs' : 'Removed from Liked Songs', 'success');
    } catch {
      toggleLikedTrackId(currentTrack.id);
      toast('Could not update liked songs', 'error');
    }
  };

  return (
    <>
      <FullScreenPlayer />

      {/* Desktop Right-Side Synchronized Lyrics Drawer */}
      <AnimatePresence>
        {lyricsOpen && (
          <motion.aside
            initial={{ x: 380, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 380, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 260 }}
            className="hidden md:flex fixed top-0 right-0 bottom-20 z-30 w-96 bg-[#171020]/98 border-l border-white/[0.08] backdrop-blur-2xl flex-col p-5"
          >
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="font-bold text-sm text-[#F7F4FF]">Synchronized Lyrics</h2>
                <p className="text-xs text-[#A196B5] truncate max-w-[260px]">
                  {currentTrack.title} — {currentTrack.artist.name}
                </p>
              </div>
              <button
                onClick={() => toggleLyricsOpen(false)}
                className="p-1.5 rounded-lg text-[#A196B5] hover:text-white hover:bg-white/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <LyricsPanel
                trackId={currentTrack.id}
                compact
                onExpandFullScreen={() => {
                  toggleLyricsOpen(false);
                  openFullScreen('lyrics');
                }}
              />
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {showLicense && (
        <div className="fixed bottom-24 left-4 right-4 sm:left-6 sm:right-auto sm:w-96 z-50 rounded-2xl bg-[#1E162A] border border-white/10 p-4 shadow-2xl text-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="font-semibold text-[#F7F4FF] flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-[#A855F7]" /> Source & License Attribution
            </span>
            <button onClick={() => setShowLicense(false)} className="text-[#A196B5] hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[#A196B5] leading-relaxed mb-2">{currentTrack.attribution}</p>
          <div className="flex items-center justify-between text-[11px] pt-2 border-t border-white/[0.07]">
            <span className="text-[#A855F7] font-medium">{currentTrack.licenseType}</span>
            {externalLink && (
              <a
                href={externalLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#D8B4FE] hover:underline"
              >
                Open Externally <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* MOBILE COMPACT FLOATING MINI-PLAYER (< md) */}
      <div className="md:hidden fixed left-2 right-2 bottom-[calc(62px+env(safe-area-inset-bottom))] z-40">
        <div
          onClick={() => openFullScreen('artwork')}
          className="relative rounded-2xl bg-[#1E162A]/95 border border-white/10 backdrop-blur-2xl shadow-2xl shadow-black/70 overflow-hidden cursor-pointer active:scale-[0.99] transition"
        >
          <div className="h-[2.5px] w-full bg-white/10">
            <div
              className="h-full bg-[#7C3AED] transition-all duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="px-2.5 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="relative w-11 h-11 rounded-xl overflow-hidden shrink-0 border border-white/10">
                {currentTrack.coverUrl ? (
                  <img src={currentTrack.coverUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  <div
                    className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(currentTrack.id)} flex items-center justify-center text-xs font-bold`}
                  >
                    {currentTrack.title.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#F7F4FF] truncate leading-tight">
                  {currentTrack.title}
                </p>
                <p className="text-[11px] text-[#A196B5] truncate mt-0.5">
                  {currentTrack.artist.name}
                  {isPreview ? ' • 30s Preview' : ' • Full Track'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
              <button
                onClick={() => openFullScreen('lyrics')}
                aria-label="Open lyrics"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#A196B5] hover:text-[#A855F7]"
              >
                <Mic2 className="w-4 h-4" />
              </button>
              <button
                onClick={handleLike}
                aria-label={isLiked ? 'Unlike track' : 'Like track'}
                className={`w-9 h-9 rounded-full flex items-center justify-center ${
                  isLiked ? 'text-[#A855F7]' : 'text-[#A196B5]'
                }`}
              >
                <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
              </button>
              <button
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="w-10 h-10 rounded-full bg-[#F7F4FF] text-[#090710] flex items-center justify-center"
              >
                {isBuffering ? (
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
      <footer className="hidden md:block fixed bottom-0 left-0 right-0 z-40 bg-[#171020]/95 border-t border-white/[0.08] backdrop-blur-2xl">
        <div className="h-[84px] px-6 flex items-center justify-between gap-4">
          {/* Left: Track Info */}
          <div className="flex items-center gap-3 min-w-0 w-[30%]">
            <button
              onClick={() => openFullScreen('artwork')}
              title="Expand full-screen player"
              className="relative group w-13 h-13 rounded-lg overflow-hidden shrink-0 border border-white/10"
            >
              {currentTrack.coverUrl ? (
                <img src={currentTrack.coverUrl} alt={currentTrack.title} className="w-full h-full object-cover" />
              ) : (
                <div
                  className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(currentTrack.id)} flex items-center justify-center text-xs font-bold`}
                >
                  {currentTrack.title.slice(0, 2).toUpperCase()}
                </div>
              )}
              <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                <Maximize2 className="w-4 h-4 text-white" />
              </span>
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <Link
                  href={
                    currentTrack.album
                      ? `/albums/${currentTrack.album.id}`
                      : `/artists/${currentTrack.artist.id}`
                  }
                  className="text-sm font-medium text-[#F7F4FF] hover:text-[#A855F7] truncate transition"
                >
                  {currentTrack.title}
                </Link>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                    isFullTrack
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-[#7C3AED]/15 text-[#D8B4FE]'
                  }`}
                >
                  {isFullTrack ? 'FULL' : '30s'}
                </span>
                <button
                  onClick={() => setShowLicense((v) => !v)}
                  title="License & attribution info"
                  className="text-[#A196B5] hover:text-[#A855F7] transition shrink-0"
                >
                  <Info className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href={`/artists/${currentTrack.artist.id}`}
                  className="text-xs text-[#A196B5] hover:text-[#F7F4FF] truncate transition"
                >
                  {currentTrack.artist.name}
                </Link>
                {error && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-rose-400 truncate">
                    <AlertTriangle className="w-3 h-3 shrink-0" /> {error}
                  </span>
                )}
              </div>
            </div>

            <button
              onClick={handleLike}
              aria-label={isLiked ? 'Unlike track' : 'Like track'}
              className={`p-2 rounded-full transition shrink-0 ${
                isLiked
                  ? 'text-[#A855F7] hover:text-[#D8B4FE]'
                  : 'text-[#A196B5] hover:text-white'
              }`}
            >
              <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
            </button>
          </div>

          {/* Center: Transport + Scrubber */}
          <div className="flex flex-col items-center justify-center flex-1 max-w-xl">
            <div className="flex items-center gap-5">
              <button
                onClick={toggleShuffle}
                aria-label="Toggle shuffle"
                className={`p-1.5 rounded-full transition ${
                  shuffle ? 'text-[#A855F7]' : 'text-[#A196B5] hover:text-white'
                }`}
              >
                <Shuffle className="w-4 h-4" />
              </button>
              <button
                onClick={prevTrack}
                aria-label="Previous track"
                className="p-1.5 text-[#F7F4FF]/80 hover:text-white transition"
              >
                <SkipBack className="w-5 h-5 fill-current" />
              </button>
              <button
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="w-10 h-10 rounded-full bg-[#F7F4FF] hover:bg-[#7C3AED] text-[#F7F4FF] flex items-center justify-center transition shadow-lg shadow-violet-500/20"
              >
                {isBuffering ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>
              <button
                onClick={nextTrack}
                aria-label="Next track"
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
                aria-label="Seek track position"
                className="sonora-range flex-1 h-1"
              />
              <span className="text-[11px] tabular-nums text-[#A196B5] w-10">
                {formatDuration(totalDuration)}
              </span>
            </div>
          </div>

          {/* Right: Lyrics, Video, Fullscreen, Queue, Volume */}
          <div className="flex items-center justify-end gap-1.5 lg:gap-2 w-[30%]">
            <button
              onClick={() => toggleLyricsOpen()}
              title="Synchronized Lyrics"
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
              onClick={() => openFullScreen('video')}
              title={currentTrack.videoId ? 'Watch Official Music Video' : 'Video Mode'}
              aria-label="Open video mode"
              className={`p-2 rounded-lg transition relative ${
                currentTrack.videoId
                  ? 'text-[#F7F4FF] hover:text-[#A855F7] hover:bg-white/5'
                  : 'text-[#A196B5]/50 hover:text-white hover:bg-white/5'
              }`}
            >
              <Video className="w-4 h-4" />
              {currentTrack.videoId && (
                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-rose-400" />
              )}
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
