'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, PanInfo } from 'framer-motion';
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
  Info,
  Plus,
  Disc3,
  Mic2,
  Video,
} from 'lucide-react';
import { usePlayerStore } from '@/store/player-store';
import { useAuthStore } from '@/store/auth-store';
import { apiFetch } from '@/lib/api';
import { formatDuration, getFallbackGradient } from '@/lib/format';
import { useToast } from '@/components/providers/ToastProvider';
import { AddToPlaylistModal } from '@/components/music/AddToPlaylistModal';
import { LyricsPanel } from './LyricsPanel';
import { VideoPlayerView } from './VideoPlayerView';
import { FrequencyVisualizer } from '@/components/brand/TunifyBrand';

export function FullScreenPlayer() {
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
  const [showInfo, setShowInfo] = useState(false);
  const [playlistModal, setPlaylistModal] = useState(false);

  if (!currentTrack) return null;

  const isLiked = likedTrackIds.includes(currentTrack.id);
  const totalDuration = duration || currentTrack.duration || 1;
  const isFullTrack =
    currentTrack.playbackAvailability === 'FULL_TRACK' ||
    currentTrack.playbackAvailability === 'FULL_STREAM';
  const isPreview = currentTrack.playbackAvailability === 'PREVIEW_ONLY';
  const externalLink =
    currentTrack.externalUrls?.appleMusic ||
    currentTrack.externalUrls?.spotify ||
    currentTrack.externalUrls?.spotifySearch ||
    currentTrack.externalUrls?.audius;

  const handleLike = async () => {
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
    } catch {
      toggleLikedTrackId(currentTrack.id);
      toast('Could not update liked songs', 'error');
    }
  };

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (fullScreenTab === 'artwork' && (info.offset.y > 95 || info.velocity.y > 450)) {
      closeFullScreen();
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
            drag={fullScreenTab === 'artwork' ? 'y' : false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.45 }}
            onDragEnd={handleDragEnd}
            className="fixed inset-0 z-50 bg-[#090710] flex flex-col overflow-hidden pt-safe pb-safe"
          >
            {/* Dynamic blurred backdrop */}
            {currentTrack.coverUrl && (
              <div
                className="pointer-events-none absolute inset-0 opacity-25 blur-3xl scale-125"
                style={{
                  backgroundImage: `url(${currentTrack.coverUrl})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }}
              />
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#090710]/65 via-[#090710]/90 to-[#090710]" />

            {/* Top Header: Dismiss | Mode Switcher (Artwork / Lyrics / Video) | Info */}
            <div className="relative z-10 px-4 sm:px-6 pt-3 pb-2 flex items-center justify-between gap-2">
              <button
                onClick={closeFullScreen}
                aria-label="Minimize player"
                className="w-10 h-10 rounded-full flex items-center justify-center text-[#F7F4FF] hover:bg-white/10 transition shrink-0"
              >
                <ChevronDown className="w-6 h-6" />
              </button>

              {/* Artwork / Lyrics / Video Switcher */}
              <div className="flex items-center gap-1 p-1 rounded-full bg-white/[0.07] border border-white/10 backdrop-blur-md">
                <button
                  onClick={() => setFullScreenTab('artwork')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition flex items-center gap-1.5 ${
                    fullScreenTab === 'artwork'
                      ? 'bg-[#7C3AED] text-[#F7F4FF]'
                      : 'text-[#A196B5] hover:text-white'
                  }`}
                >
                  <Disc3 className="w-3.5 h-3.5" /> Track
                </button>
                <button
                  onClick={() => setFullScreenTab('lyrics')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition flex items-center gap-1.5 ${
                    fullScreenTab === 'lyrics'
                      ? 'bg-[#7C3AED] text-[#F7F4FF]'
                      : 'text-[#A196B5] hover:text-white'
                  }`}
                >
                  <Mic2 className="w-3.5 h-3.5" /> Lyrics
                </button>
                <button
                  onClick={() => setFullScreenTab('video')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition flex items-center gap-1.5 ${
                    fullScreenTab === 'video'
                      ? 'bg-[#7C3AED] text-[#F7F4FF]'
                      : 'text-[#A196B5] hover:text-white'
                  }`}
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>Video</span>
                  {currentTrack.videoId && (
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                  )}
                </button>
              </div>

              <button
                onClick={() => setShowInfo((v) => !v)}
                aria-label="Track license info"
                className={`w-10 h-10 rounded-full flex items-center justify-center transition shrink-0 ${
                  showInfo ? 'bg-[#7C3AED]/20 text-[#A855F7]' : 'text-[#A196B5] hover:text-white'
                }`}
              >
                <Info className="w-5 h-5" />
              </button>
            </div>

            {/* Center Stage */}
            <div className="relative z-10 flex-1 flex flex-col justify-between px-5 sm:px-8 pb-6 pt-2 max-w-4xl w-full mx-auto min-h-0">
              {showInfo && (
                <div className="mb-3 rounded-2xl bg-[#1E162A]/95 border border-white/10 p-4 text-xs space-y-1.5 shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#F7F4FF]">{currentTrack.licenseType}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isFullTrack
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-[#7C3AED]/20 text-[#D8B4FE]'
                      }`}
                    >
                      {isFullTrack ? 'FULL TRACK' : isPreview ? '30s PREVIEW' : 'METADATA'}
                    </span>
                  </div>
                  <p className="text-[#A196B5] leading-relaxed">{currentTrack.attribution}</p>
                </div>
              )}

              {/* TAB 1: ARTWORK */}
              {fullScreenTab === 'artwork' && (
                <div className="flex-1 flex flex-col items-center justify-center gap-4 py-2 min-h-0 max-w-md w-full mx-auto">
                  <div className="relative w-full max-w-[300px] sm:max-w-[340px] aspect-square rounded-3xl overflow-hidden shadow-2xl shadow-black/70 border border-white/10">
                    {currentTrack.coverUrl ? (
                      <img
                        src={currentTrack.coverUrl}
                        alt={currentTrack.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div
                        className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(currentTrack.id)} flex items-center justify-center`}
                      >
                        <Disc3 className="w-20 h-20 text-white/30" />
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5 text-[11px] uppercase tracking-[0.2em] text-[#D8B4FE]/80">
                    <FrequencyVisualizer playing={isPlaying} bars={7} height={14} />
                    <span>{isPlaying ? 'Feel The Frequency' : 'Paused'}</span>
                  </div>
                </div>
              )}

              {/* TAB 2: FULLSCREEN SYNCHRONIZED LYRICS */}
              {fullScreenTab === 'lyrics' && (
                <div className="flex-1 min-h-0 flex flex-col max-w-2xl w-full mx-auto">
                  <LyricsPanel trackId={currentTrack.id} />
                </div>
              )}

              {/* TAB 3: OFFICIAL MUSIC VIDEO & SUBTITLES */}
              {fullScreenTab === 'video' && (
                <div className="flex-1 min-h-0 overflow-y-auto flex items-center justify-center py-2">
                  <VideoPlayerView track={currentTrack} />
                </div>
              )}

              {/* Bottom Persistent Controls */}
              <div className="pt-3 space-y-4 max-w-xl w-full mx-auto shrink-0">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg sm:text-xl font-bold text-[#F7F4FF] truncate">
                        {currentTrack.title}
                      </h2>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          isFullTrack
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-[#7C3AED]/20 text-[#D8B4FE]'
                        }`}
                      >
                        {isFullTrack ? 'FULL' : '30s'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <Link
                        href={`/artists/${currentTrack.artist.id}`}
                        onClick={closeFullScreen}
                        className="text-xs sm:text-sm text-[#A196B5] hover:text-[#A855F7] truncate transition"
                      >
                        {currentTrack.artist.name}
                      </Link>
                      {isPreview && externalLink && (
                        <a
                          href={externalLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-[#D8B4FE] hover:underline inline-flex items-center gap-1 shrink-0"
                        >
                          Full External <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    {error && <p className="text-xs text-rose-400 mt-1">{error}</p>}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={handleLike}
                      aria-label="Like track"
                      className={`w-10 h-10 rounded-full flex items-center justify-center ${
                        isLiked ? 'text-[#A855F7]' : 'text-[#A196B5] hover:text-white'
                      }`}
                    >
                      <Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
                    </button>
                    <button
                      onClick={() => {
                        if (!user) {
                          toast('Sign in to add tracks to playlists', 'info');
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
                    aria-label="Seek track position"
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
                      shuffle ? 'text-[#A855F7]' : 'text-[#A196B5] hover:text-white'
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
                    className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#F7F4FF] hover:bg-[#7C3AED] text-[#F7F4FF] flex items-center justify-center shadow-xl shadow-violet-500/30 transition active:scale-95"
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
                    onClick={nextTrack}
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
        <AddToPlaylistModal track={currentTrack} onClose={() => setPlaylistModal(false)} />
      )}
    </>
  );
}
