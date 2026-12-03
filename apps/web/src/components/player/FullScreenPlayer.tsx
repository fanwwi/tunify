'use client';

import React, { useEffect, useState } from 'react';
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
  Sparkles,
  Columns2,
  MonitorPlay,
} from 'lucide-react';
import { usePlayerStore } from '@/store/player-store';
import { useAuthStore } from '@/store/auth-store';
import { apiFetch } from '@/lib/api';
import { formatDuration } from '@/lib/format';
import { useToast } from '@/components/providers/ToastProvider';
import { AddToPlaylistModal } from '@/components/music/AddToPlaylistModal';
import { FrequencyVisualizer } from '@/components/brand/TunifyBrand';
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
  const [desktopMode, setDesktopMode] = useState<'split' | 'theater'>('split');

  // Notify YouTubePlayerHost whenever fullscreen layout shifts so the video glides into the exact slot
  useEffect(() => {
    if (!fullScreenOpen || typeof window === 'undefined') return;
    const fire = () => window.dispatchEvent(new CustomEvent('tunify-fs-layout-change'));
    fire();
    const raf = requestAnimationFrame(fire);
    const t1 = window.setTimeout(fire, 120);
    const t2 = window.setTimeout(fire, 320);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [fullScreenOpen, fullScreenTab, desktopMode, currentSong?.videoId]);

  if (!currentSong) return null;

  const isLiked = likedTrackIds.includes(currentSong.videoId);
  const totalDuration = duration || currentSong.durationSec || 1;
  const progressPct = Math.min(100, Math.max(0, (currentTime / totalDuration) * 100));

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

  const renderControls = (compactLayout = false) => (
    <div className={`space-y-3 sm:space-y-4 w-full shrink-0 ${compactLayout ? '' : 'max-w-xl mx-auto'}`}>
      {/* Title, Artist & Quick Actions */}
      <div className="flex items-center justify-between gap-2 sm:gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Link
              href={`/song/${currentSong.videoId}`}
              onClick={closeFullScreen}
              className="text-lg sm:text-2xl font-bold text-[#F7F4FF] hover:text-[#E9D5FF] truncate block tracking-tight transition"
            >
              {currentSong.title}
            </Link>
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <p className="text-xs sm:text-sm text-[#C4B5FD]/80 truncate font-medium">
              {currentSong.artist}
            </p>
            <FrequencyVisualizer playing={isPlaying} bars={4} height={12} className="shrink-0" />
          </div>
          {error && <p className="text-xs text-rose-400 mt-1">{error}</p>}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleLike}
            aria-label="Favorite song"
            className={`w-10 h-10 rounded-full flex items-center justify-center transition ${
              isLiked
                ? 'text-[#C084FC] bg-[#A855F7]/15 shadow-[0_0_24px_-4px_rgba(192,132,252,0.75)]'
                : 'text-[#A196B5] hover:text-white hover:bg-white/[0.07]'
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
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#A196B5] hover:text-white hover:bg-white/[0.07] transition"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Luminous Scrubber */}
      <div className="space-y-1.5">
        <div className="relative flex items-center h-4 group">
          <div className="w-full h-1.5 rounded-full bg-white/[0.1] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] via-[#A855F7] to-[#E9D5FF] shadow-[0_0_16px_rgba(192,132,252,0.85)] transition-[width] duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={totalDuration}
            step={0.25}
            value={Math.min(currentTime, totalDuration)}
            onChange={(e) => requestSeek(parseFloat(e.target.value))}
            aria-label="Seek position"
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </div>
        <div className="flex justify-between text-[11px] tabular-nums text-[#C4B5FD]/65">
          <span>{formatDuration(currentTime)}</span>
          <span>{formatDuration(totalDuration)}</span>
        </div>
      </div>

      {/* Transport Controls */}
      <div className="flex items-center justify-between gap-1 pt-0.5">
        <button
          type="button"
          onClick={toggleShuffle}
          aria-label="Shuffle"
          className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition ${
            shuffle || smartShuffleActive
              ? 'text-[#C084FC] bg-[#7C3AED]/15'
              : 'text-[#A196B5] hover:text-white hover:bg-white/[0.06]'
          }`}
        >
          <Shuffle className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>
        <button
          type="button"
          onClick={prevTrack}
          aria-label="Previous"
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center text-[#F7F4FF] hover:bg-white/10 transition"
        >
          <SkipBack className="w-5 h-5 sm:w-6 sm:h-6 fill-current" />
        </button>
        <button
          type="button"
          onClick={togglePlay}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          className="w-13 h-13 sm:w-15 sm:h-15 rounded-full bg-gradient-to-br from-[#9333EA] via-[#7C3AED] to-[#C084FC] hover:brightness-110 text-[#FFFFFF] flex items-center justify-center shadow-[0_0_40px_-4px_rgba(168,85,247,0.9)] transition active:scale-95"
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
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center text-[#F7F4FF] hover:bg-white/10 transition"
        >
          <SkipForward className="w-5 h-5 sm:w-6 sm:h-6 fill-current" />
        </button>
        <button
          type="button"
          onClick={cycleRepeat}
          aria-label="Repeat"
          className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition ${
            repeatMode !== 'off'
              ? 'text-[#C084FC] bg-[#7C3AED]/15'
              : 'text-[#A196B5] hover:text-white hover:bg-white/[0.06]'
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
      <div className="flex items-center justify-between gap-4 pt-1">
        <div className="hidden sm:flex items-center gap-2.5 flex-1 max-w-[180px]">
          <button
            type="button"
            onClick={toggleMute}
            className="text-[#A196B5] hover:text-white transition"
          >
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
            aria-label="Volume"
            className="sonora-range flex-1"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            closeFullScreen();
            toggleQueueOpen(true);
          }}
          className="ml-auto px-4 py-2 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.07] text-xs font-medium leading-none text-[#F7F4FF] inline-flex items-center gap-2 transition backdrop-blur-md"
        >
          <ListMusic className="w-4 h-4 text-[#C084FC] shrink-0" />
          <span>Queue</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <AnimatePresence>
        {fullScreenOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="fixed inset-0 z-50 bg-[#080510] flex flex-col overflow-hidden pt-safe pb-safe"
          >
            {/* Multi-layered Aesthetic Ambient Glow Backdrop */}
            <div
              className={`pointer-events-none absolute inset-0 opacity-38 blur-[95px] scale-125 saturate-150 transition-all duration-1000 ${
                isPlaying ? 'animate-aurora-a' : 'anim-paused'
              }`}
              style={{
                backgroundImage: `url(${currentSong.thumbnailUrl})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
            />
            {/* Living Neon Aurora Orbs */}
            <div
              className={`pointer-events-none absolute -top-24 -left-20 w-[56vw] h-[56vw] max-w-[700px] max-h-[700px] rounded-full blur-[130px] animate-aurora-a ${
                isPlaying ? '' : 'anim-paused'
              }`}
              style={{
                background:
                  'radial-gradient(circle, rgba(124,58,237,0.68) 0%, rgba(168,85,247,0.34) 45%, transparent 72%)',
              }}
            />
            <div
              className={`pointer-events-none absolute -bottom-28 -right-16 w-[52vw] h-[52vw] max-w-[680px] max-h-[680px] rounded-full blur-[140px] animate-aurora-b ${
                isPlaying ? '' : 'anim-paused'
              }`}
              style={{
                background:
                  'radial-gradient(circle, rgba(236,72,153,0.38) 0%, rgba(139,92,246,0.4) 48%, transparent 74%)',
              }}
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#080510]/60 via-[#0A0614]/72 to-[#07040E]/92" />

            {/* Top Header Bar */}
            <header className="relative z-10 px-3 sm:px-8 pt-3 pb-2 flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={closeFullScreen}
                aria-label="Minimize player"
                className="w-10 h-10 rounded-full flex items-center justify-center text-[#F7F4FF] bg-white/[0.06] hover:bg-white/[0.12] backdrop-blur-md transition shrink-0"
              >
                <ChevronDown className="w-5 h-5" />
              </button>

              {/* Mobile switcher (< lg): Player / Lyrics */}
              <div className="flex lg:hidden items-center gap-1 p-1 rounded-full bg-white/[0.07] border border-white/[0.07] backdrop-blur-xl">
                <button
                  type="button"
                  onClick={() => setFullScreenTab('player')}
                  className={`px-3.5 py-1.5 rounded-full text-[11px] font-semibold leading-none transition inline-flex items-center gap-1.5 ${
                    fullScreenTab === 'player'
                      ? 'bg-[#7C3AED] text-[#F7F4FF] shadow-[0_0_18px_-4px_rgba(168,85,247,0.85)]'
                      : 'text-[#A196B5] hover:text-white'
                  }`}
                >
                  <MonitorPlay className="w-3.5 h-3.5" />
                  <span>Player</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFullScreenTab('lyrics')}
                  className={`px-3.5 py-1.5 rounded-full text-[11px] font-semibold leading-none transition inline-flex items-center gap-1.5 ${
                    fullScreenTab === 'lyrics'
                      ? 'bg-[#7C3AED] text-[#F7F4FF] shadow-[0_0_18px_-4px_rgba(168,85,247,0.85)]'
                      : 'text-[#A196B5] hover:text-white'
                  }`}
                >
                  <Mic2 className="w-3.5 h-3.5" />
                  <span>Lyrics</span>
                </button>
              </div>

              {/* Desktop switcher (lg+): Split Cinema + Lyrics (default) vs Theater */}
              <div className="hidden lg:flex items-center gap-1 p-1 rounded-full bg-white/[0.06] border border-white/[0.08] backdrop-blur-xl">
                <button
                  type="button"
                  onClick={() => setDesktopMode('split')}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold leading-none transition inline-flex items-center gap-1.5 ${
                    desktopMode === 'split'
                      ? 'bg-gradient-to-r from-[#7C3AED] to-[#A855F7] text-[#F7F4FF] shadow-[0_0_20px_-4px_rgba(168,85,247,0.85)]'
                      : 'text-[#C4B5FD]/75 hover:text-white'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  <span>Cinema &amp; Lyrics</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDesktopMode('theater')}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold leading-none transition inline-flex items-center gap-1.5 ${
                    desktopMode === 'theater'
                      ? 'bg-gradient-to-r from-[#7C3AED] to-[#A855F7] text-[#F7F4FF] shadow-[0_0_20px_-4px_rgba(168,85,247,0.85)]'
                      : 'text-[#C4B5FD]/75 hover:text-white'
                  }`}
                >
                  <MonitorPlay className="w-3.5 h-3.5" />
                  <span>Theater Video</span>
                </button>
              </div>

              <a
                href={currentSong.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.07] text-[11px] font-medium leading-none text-[#E9D5FF] inline-flex items-center gap-1.5 shrink-0 backdrop-blur-md transition"
              >
                <span className="hidden sm:inline">YouTube</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            </header>

            {/* MAIN CONTENT STAGE */}
            <div className="relative z-10 flex-1 min-h-0 w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 pb-5 sm:pb-7 pt-2 flex flex-col">
              {/* DESKTOP SPLIT-SCREEN CINEMA + LIVING LYRICS (lg+, split mode) */}
              {desktopMode === 'split' ? (
                <div className="hidden lg:grid lg:grid-cols-12 lg:grid-rows-[minmax(0,1fr)] gap-8 xl:gap-12 flex-1 min-h-0 overflow-hidden">
                  {/* Left Column: Glowing Video Stage + Controls */}
                  <div className="col-span-5 flex flex-col justify-center gap-5 min-w-0 min-h-0 overflow-y-auto no-scrollbar">
                    {/* Ambient Glow Halo Frame around the live YouTube video slot */}
                    <div className="relative w-full">
                      <div
                        className={`pointer-events-none absolute -inset-4 rounded-[32px] blur-2xl transition-opacity duration-700 ${
                          isPlaying ? 'animate-rhythm-halo opacity-80' : 'opacity-35'
                        }`}
                        style={{
                          background:
                            'radial-gradient(circle at 50% 50%, rgba(168,85,247,0.58) 0%, rgba(236,72,153,0.28) 55%, transparent 78%)',
                        }}
                      />
                      {/* Exact docking target measured by YouTubePlayerHost (28px header + 16:9 viewport) */}
                      <div
                        id="tunify-fullscreen-video-slot"
                        className="relative w-full rounded-2xl overflow-hidden bg-black/30 ring-1 ring-white/10"
                      >
                        <div className="h-[26px]" />
                        <div className="w-full aspect-video" />
                      </div>
                    </div>

                    {/* Track Badges */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="px-3 py-1 rounded-full bg-white/[0.06] border border-white/[0.06] text-[#E9D5FF] backdrop-blur-md">
                        {currentSong.contentTypeLabel}
                      </span>
                      {currentSong.genre && (
                        <span className="px-3 py-1 rounded-full bg-white/[0.05] text-[#C4B5FD]/80">
                          {currentSong.genre}
                        </span>
                      )}
                      {smartShuffleActive && (
                        <span className="px-3 py-1 rounded-full bg-[#7C3AED]/25 text-[#E9D5FF] inline-flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          <span>Smart Shuffle</span>
                        </span>
                      )}
                    </div>

                    {renderControls(true)}
                  </div>

                  {/* Right Column: Floating Aesthetic Living Lyrics beside the song */}
                  <div className="col-span-7 h-full min-h-0 flex flex-col rounded-[30px] bg-white/[0.028] backdrop-blur-xl border border-white/[0.07] px-6 xl:px-8 py-5 shadow-[0_0_80px_-24px_rgba(168,85,247,0.42)] relative overflow-hidden">
                    <div
                      className={`pointer-events-none absolute -top-24 right-0 w-72 h-72 rounded-full blur-[95px] opacity-35 ${
                        isPlaying ? 'animate-rhythm-halo' : ''
                      }`}
                      style={{
                        background:
                          'radial-gradient(circle, rgba(192,132,252,0.7) 0%, rgba(124,58,237,0.2) 60%, transparent 80%)',
                      }}
                    />
                    <div className="relative z-10 flex-1 min-h-0 flex flex-col">
                      <LyricsPanel
                        videoId={currentSong.videoId}
                        title={currentSong.title}
                        artist={currentSong.artist}
                        variant="cinema"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                /* DESKTOP THEATER VIDEO MODE (lg+, theater mode) */
                <div className="hidden lg:flex flex-col justify-between items-center flex-1 min-h-0 gap-4">
                  <div className="flex-1 flex flex-col items-center justify-center w-full max-w-3xl">
                    <div className="relative w-full">
                      <div
                        className={`pointer-events-none absolute -inset-5 rounded-[36px] blur-3xl ${
                          isPlaying ? 'animate-rhythm-halo opacity-80' : 'opacity-35'
                        }`}
                        style={{
                          background:
                            'radial-gradient(circle, rgba(168,85,247,0.58) 0%, rgba(236,72,153,0.25) 55%, transparent 78%)',
                        }}
                      />
                      <div
                        id="tunify-fullscreen-video-slot"
                        className="relative w-full rounded-2xl overflow-hidden bg-black/30 ring-1 ring-white/10"
                      >
                        <div className="h-[26px]" />
                        <div className="w-full aspect-video" />
                      </div>
                    </div>
                  </div>
                  {renderControls(false)}
                </div>
              )}

              {/* MOBILE & TABLET LAYOUT (< lg) */}
              <div className="flex lg:hidden flex-col justify-between flex-1 min-h-0 gap-3">
                {fullScreenTab === 'player' ? (
                  <div className="flex-1 flex flex-col items-center justify-center gap-3 min-h-0">
                    <div className="relative w-full max-w-xl">
                      <div
                        className={`pointer-events-none absolute -inset-3 rounded-3xl blur-2xl ${
                          isPlaying ? 'animate-rhythm-halo opacity-75' : 'opacity-30'
                        }`}
                        style={{
                          background:
                            'radial-gradient(circle, rgba(168,85,247,0.55) 0%, rgba(236,72,153,0.25) 55%, transparent 78%)',
                        }}
                      />
                      <div
                        id="tunify-fullscreen-video-slot-mobile"
                        className="relative w-full rounded-2xl overflow-hidden bg-black/30 ring-1 ring-white/10"
                      >
                        <div className="h-[26px]" />
                        <div className="w-full aspect-video" />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-[#C4B5FD]/85">
                      <span className="px-2.5 py-1 rounded-full bg-white/[0.06] text-[#E9D5FF]">
                        {currentSong.contentTypeLabel}
                      </span>
                      {currentSong.genre && (
                        <span className="px-2.5 py-1 rounded-full bg-white/[0.05]">
                          {currentSong.genre}
                        </span>
                      )}
                      {smartShuffleActive && (
                        <span className="px-2.5 py-1 rounded-full bg-[#7C3AED]/25 text-[#E9D5FF]">
                          Smart Shuffle
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 min-h-0 flex flex-col max-w-2xl w-full mx-auto pt-28 sm:pt-4 rounded-3xl bg-white/[0.025] border border-white/[0.06] px-3 sm:px-5 py-3 backdrop-blur-xl">
                    <LyricsPanel
                      videoId={currentSong.videoId}
                      title={currentSong.title}
                      artist={currentSong.artist}
                      variant="cinema"
                    />
                  </div>
                )}

                {renderControls(false)}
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
