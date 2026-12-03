'use client';

import React, { Suspense, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { UserCheck, Play, ExternalLink, Loader2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { SongRow } from '@/components/music/SongRow';
import { ApiSetupNotice } from '@/components/music/ApiSetupNotice';
import { ErrorState } from '@/components/ui/StateViews';
import { usePlayerStore } from '@/store/player-store';
import { useAuthStore } from '@/store/auth-store';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api';
import type { YouTubeArtistSummary, YouTubeSong } from '@/types';

function ChannelContent() {
  const params = useParams<{ channelId: string }>();
  const searchParams = useSearchParams();
  const channelId = params.channelId;
  const fallbackName = searchParams.get('name') || 'Artist';

  const { playSong } = usePlayerStore();
  const { user } = useAuthStore();
  const { toast, notifyError } = useToast();
  const queryClient = useQueryClient();
  const [following, setFollowing] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['yt-channel', channelId, fallbackName],
    queryFn: () =>
      apiFetch<{
        channel: YouTubeArtistSummary | null;
        videos: YouTubeSong[];
        apiConfigured: boolean;
        warning?: string;
      }>(`/youtube/channels/${channelId}?name=${encodeURIComponent(fallbackName)}`),
    enabled: Boolean(channelId),
  });

  const artistName = data?.channel?.name || fallbackName;

  const handleFollowArtist = async () => {
    if (!user) {
      toast('Sign in to save Favorite Artists', 'info');
      return;
    }
    try {
      const res = await apiFetch<{ following: boolean }>('/library/artists', {
        method: 'POST',
        body: JSON.stringify({
          channelId,
          artistName,
          thumbnailUrl: data?.channel?.thumbnailUrl || data?.videos?.[0]?.thumbnailUrl || undefined,
          countryCode: data?.channel?.country || undefined,
        }),
      });
      setFollowing(res.following);
      queryClient.invalidateQueries({ queryKey: ['library'] });
      toast(res.following ? `Saved ${artistName} to Favorite Artists` : 'Removed from Favorite Artists', 'success');
    } catch (err) {
      notifyError(err, 'favorite_add');
    }
  };

  return (
    <div className="space-y-6">
      <ApiSetupNotice apiConfigured={data?.apiConfigured} warning={data?.warning} />

      <div className="rounded-3xl bg-gradient-to-br from-[#231438] via-[#171020] to-[#090710] border border-white/[0.08] p-4 min-[360px]:p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-5">
        <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-[#A855F7]/50 bg-[#090710] shrink-0">
            {data?.channel?.thumbnailUrl || data?.videos?.[0]?.thumbnailUrl ? (
              <img
                src={data?.channel?.thumbnailUrl || data?.videos?.[0]?.thumbnailUrl}
                alt={artistName}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-2xl font-black text-[#D8B4FE]">
                {artistName.slice(0, 1).toUpperCase()}
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#A855F7]">
              YouTube Artist Channel
            </p>
            <h1 className="text-xl min-[360px]:text-2xl sm:text-3xl font-black text-[#F7F4FF] break-words">{artistName}</h1>
            {data?.channel?.country && (
              <p className="text-xs text-[#A196B5] mt-0.5">Region: {data.channel.country}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data?.videos && data.videos.length > 0 && (
            <button
              onClick={() => playSong(data.videos[0], data.videos, { type: 'artist' })}
              className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-white text-xs font-bold inline-flex items-center gap-2 transition"
            >
              <Play className="w-4 h-4 fill-current" /> Play Songs
            </button>
          )}
          <button
            onClick={handleFollowArtist}
            className={`px-4 py-2.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition ${
              following
                ? 'bg-[#7C3AED]/25 border-[#A855F7] text-[#D8B4FE]'
                : 'bg-white/[0.06] border-white/10 text-white hover:bg-white/10'
            }`}
          >
            <UserCheck className="w-4 h-4" />
            {following ? 'Saved Artist' : 'Save Artist'}
          </button>
          <a
            href={`https://www.youtube.com/channel/${channelId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#D8B4FE] inline-flex items-center gap-1.5 transition"
          >
            YouTube Channel <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      <div className="rounded-3xl bg-[#171020] border border-white/[0.07] p-4 sm:p-5">
        <h2 className="text-sm font-bold text-[#F7F4FF] mb-3">Music Videos &amp; Tracks</h2>
        {isError ? (
          <ErrorState error={error} context="music" onRetry={() => refetch()} compact />
        ) : isLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#A196B5]">
            <Loader2 className="w-4 h-4 animate-spin text-[#A855F7]" /> Loading artist tracks...
          </div>
        ) : data?.videos?.length ? (
          <div className="space-y-1">
            {data.videos.map((song, idx) => (
              <SongRow key={song.videoId} song={song} index={idx} queue={data.videos} contextType="artist" />
            ))}
          </div>
        ) : (
          <p className="text-xs text-[#A196B5] py-8 text-center">No videos loaded for this channel yet.</p>
        )}
      </div>
    </div>
  );
}

export default function ChannelPage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="p-8 text-xs text-[#A196B5]">Loading artist...</div>}>
        <ChannelContent />
      </Suspense>
    </AppShell>
  );
}
