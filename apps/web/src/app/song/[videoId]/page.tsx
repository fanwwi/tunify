'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Play, Pause, Heart, Plus, ExternalLink, Maximize2, BadgeCheck, Mic2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { LyricsPanel } from '@/components/player/LyricsPanel';
import { AddToPlaylistModal } from '@/components/music/AddToPlaylistModal';
import { ApiSetupNotice } from '@/components/music/ApiSetupNotice';
import { usePlayerStore } from '@/store/player-store';
import { useAuthStore } from '@/store/auth-store';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api';
import { formatDuration } from '@/lib/format';
import type { YouTubeSong } from '@/types';

export default function SongDetailPage() {
  const params = useParams<{ videoId: string }>();
  const videoId = params.videoId;
  const { currentSong, isPlaying, playSong, togglePlay, openFullScreen } = usePlayerStore();
  const { user, likedTrackIds, toggleLikedTrackId } = useAuthStore();
  const { toast, notifyError } = useToast();
  const [playlistModal, setPlaylistModal] = useState(false);

  const { data } = useQuery({
    queryKey: ['yt-video-detail', videoId],
    queryFn: () =>
      apiFetch<{ video: YouTubeSong | null; apiConfigured: boolean; quotaExceeded: boolean }>(
        `/youtube/videos/${videoId}`,
      ),
    enabled: Boolean(videoId),
  });

  const song: YouTubeSong = data?.video ||
    (currentSong?.videoId === videoId
      ? currentSong
      : {
          videoId,
          title: `YouTube Video (${videoId})`,
          rawTitle: videoId,
          artist: 'YouTube Artist',
          channelId: '',
          channelTitle: 'YouTube',
          thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          durationSec: 0,
          publishedAt: new Date().toISOString(),
          contentType: 'OTHER',
          contentTypeLabel: 'Music Video',
          verifiedOfficial: false,
          availability: 'AVAILABLE',
          embeddable: true,
          youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
        });

  const isCurrent = currentSong?.videoId === videoId;
  const isLiked = likedTrackIds.includes(videoId);

  const handleLike = async () => {
    if (!user) {
      toast('Sign in to save Favorite Songs', 'info');
      return;
    }
    const wasLiked = isLiked;
    toggleLikedTrackId(videoId);
    try {
      const res = await apiFetch<{ liked: boolean }>(`/library/liked/${videoId}`, {
        method: 'POST',
        body: JSON.stringify({
          title: song.title,
          artist: song.artist,
          channelId: song.channelId,
          channelTitle: song.channelTitle,
          thumbnailUrl: song.thumbnailUrl,
          durationSec: song.durationSec,
          contentType: song.contentType,
          verifiedOfficial: song.verifiedOfficial,
        }),
      });
      toggleLikedTrackId(videoId, res.liked);
      toast(res.liked ? 'Saved to Favorite Songs' : 'Removed from Favorites', 'success');
    } catch (err) {
      toggleLikedTrackId(videoId, wasLiked);
      notifyError(err, wasLiked ? 'favorite_remove' : 'favorite_add');
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <ApiSetupNotice apiConfigured={data?.apiConfigured} />

        {/* Song Hero */}
        <div className="rounded-3xl bg-gradient-to-br from-[#231438] via-[#171020] to-[#090710] border border-white/[0.08] p-6 sm:p-8 flex flex-col md:flex-row gap-6 items-start md:items-center">
          <div className="w-full md:w-72 aspect-video rounded-2xl overflow-hidden border border-white/10 shrink-0 bg-black">
            <img src={song.thumbnailUrl} alt={song.title} className="w-full h-full object-cover" />
          </div>

          <div className="space-y-3 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#7C3AED]/25 text-[#D8B4FE] inline-flex items-center gap-1">
                {song.verifiedOfficial && <BadgeCheck className="w-3.5 h-3.5" />}
                {song.contentTypeLabel}
              </span>
              {song.durationSec > 0 && (
                <span className="text-xs text-[#A196B5]">{formatDuration(song.durationSec)}</span>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-black text-[#F7F4FF] leading-tight">
              {song.title}
            </h1>

            <div className="text-sm text-[#A196B5]">
              {song.channelId ? (
                <Link
                  href={`/channel/${song.channelId}?name=${encodeURIComponent(song.artist)}`}
                  className="text-[#D8B4FE] hover:underline font-medium"
                >
                  {song.artist}
                </Link>
              ) : (
                <span className="text-[#D8B4FE] font-medium">{song.artist}</span>
              )}
              <span> • Channel: {song.channelTitle}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                onClick={() => (isCurrent ? togglePlay() : playSong(song, [song], { type: 'song_page' }))}
                className="px-6 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-white text-xs font-bold inline-flex items-center gap-2 transition shadow-lg shadow-violet-600/30"
              >
                {isCurrent && isPlaying ? (
                  <>
                    <Pause className="w-4 h-4 fill-current" /> Pause
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" /> Play in YouTube Player
                  </>
                )}
              </button>

              <button
                onClick={handleLike}
                className={`px-4 py-2.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                  isLiked
                    ? 'bg-[#7C3AED]/25 border-[#A855F7] text-[#D8B4FE]'
                    : 'bg-white/[0.05] border-white/10 text-[#F7F4FF] hover:bg-white/10'
                }`}
              >
                <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                {isLiked ? 'Favorited' : 'Favorite'}
              </button>

              <button
                onClick={() => {
                  if (!user) {
                    toast('Sign in to add songs to playlists', 'info');
                    return;
                  }
                  setPlaylistModal(true);
                }}
                className="px-4 py-2.5 rounded-full bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#F7F4FF] inline-flex items-center gap-1.5 transition"
              >
                <Plus className="w-4 h-4" /> Add to Playlist
              </button>

              <a
                href={song.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-full bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#D8B4FE] inline-flex items-center gap-1.5 transition"
              >
                Watch on YouTube <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>

        {/* Dedicated Song Page Lyrics Section */}
        <section className="relative overflow-hidden rounded-3xl bg-[#120B1F]/90 border border-white/[0.08] p-6 min-h-[480px] flex flex-col shadow-[0_0_70px_-28px_rgba(168,85,247,0.45)]">
          <div
            className="pointer-events-none absolute -top-28 right-0 w-80 h-80 rounded-full blur-[110px] opacity-30"
            style={{
              background:
                'radial-gradient(circle, rgba(168,85,247,0.75) 0%, rgba(236,72,153,0.3) 55%, transparent 78%)',
            }}
          />
          <div className="relative z-10 flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#F7F4FF] flex items-center gap-2">
              <Mic2 className="w-4 h-4 text-[#C084FC]" /> Live Lyrics &amp; Translations
            </h2>
            <button
              type="button"
              onClick={() => {
                if (!isCurrent) playSong(song, [song], { type: 'song_page' });
                openFullScreen('lyrics');
              }}
              className="px-4 py-1.5 rounded-full bg-gradient-to-r from-[#7C3AED]/30 to-[#A855F7]/30 hover:from-[#7C3AED]/50 hover:to-[#A855F7]/50 border border-[#A855F7]/30 text-xs font-semibold text-[#E9D5FF] inline-flex items-center gap-1.5 transition"
            >
              <Maximize2 className="w-3.5 h-3.5" /> Fullscreen Cinema
            </button>
          </div>

          <div className="relative z-10 flex-1 min-h-0 max-h-[540px] flex flex-col">
            <LyricsPanel videoId={videoId} title={song.title} artist={song.artist} variant="cinema" />
          </div>
        </section>
      </div>

      {playlistModal && <AddToPlaylistModal song={song} onClose={() => setPlaylistModal(false)} />}
    </AppShell>
  );
}
