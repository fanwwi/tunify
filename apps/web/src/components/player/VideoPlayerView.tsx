'use client';

import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Video, Subtitles, ExternalLink } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { usePlayerStore } from '@/store/player-store';
import type { Track, TrackLyricsPayload } from '@/types';

export function VideoPlayerView({ track }: { track: Track }) {
  const { setPlaying } = usePlayerStore();
  const [selectedSubLang, setSelectedSubLang] = useState<string>('en');
  const [elapsedSec, setElapsedSec] = useState(0);

  const { data } = useQuery({
    queryKey: ['track-lyrics', track.id],
    queryFn: () => apiFetch<TrackLyricsPayload>(`/lyrics/track/${track.id}`),
  });

  const videoId = track.videoId || data?.videoId;
  const embedUrl =
    track.videoEmbedUrl ||
    data?.videoEmbedUrl ||
    (videoId ? `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1` : null);

  // Pause HTML5 audio when viewing embedded video so audio streams never overlap
  useEffect(() => {
    if (embedUrl) {
      setPlaying(false);
    }
  }, [embedUrl, setPlaying]);

  // Lightweight subtitle clock when subtitles are active
  useEffect(() => {
    setElapsedSec(0);
    if (!data?.subtitles?.length || selectedSubLang === 'off') return;
    const timer = setInterval(() => {
      setElapsedSec((s) => (s >= 26 ? 0 : s + 0.5));
    }, 500);
    return () => clearInterval(timer);
  }, [track.id, selectedSubLang, data?.subtitles?.length]);

  const activeSubTrack =
    selectedSubLang === 'off'
      ? null
      : data?.subtitles.find((s) => s.language === selectedSubLang) || data?.subtitles[0] || null;

  const activeCue = activeSubTrack?.cues.find(
    (c) => elapsedSec * 1000 >= c.startMs && elapsedSec * 1000 <= c.endMs,
  );

  if (!embedUrl) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-16 px-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center mb-4">
          <Video className="w-6 h-6 text-[#A196B5]" />
        </div>
        <p className="text-base font-semibold text-[#F7F4FF]">Audio-Only Track</p>
        <p className="text-xs text-[#A196B5] mt-1.5 max-w-xs leading-relaxed">
          No official embedded music video is attached to this track yet.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 w-full max-w-3xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/15 text-rose-300 font-medium">
          <Video className="w-3.5 h-3.5" /> Official YouTube Embed (Video Mode)
        </span>
        <a
          href={`https://www.youtube.com/watch?v=${videoId}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#A196B5] hover:text-[#A855F7] inline-flex items-center gap-1 transition"
        >
          Watch on YouTube <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-white/10 shadow-2xl">
        <iframe
          src={embedUrl}
          title={`${track.title} — ${track.artist.name} Official Music Video`}
          className="w-full h-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />

        {/* Multi-language WebVTT/SRT Subtitle Overlay */}
        {activeCue && (
          <div className="pointer-events-none absolute bottom-10 left-4 right-4 flex justify-center">
            <div className="px-4 py-2 rounded-xl bg-black/80 backdrop-blur-md text-xs sm:text-sm text-[#F7F4FF] text-center max-w-xl shadow-xl border border-white/10">
              {activeCue.text}
            </div>
          </div>
        )}
      </div>

      {/* Subtitle Language Selector (English / Russian / Kyrgyz / Off) */}
      {data?.subtitles && data.subtitles.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 p-3 rounded-2xl bg-[#171020] border border-white/[0.07]">
          <span className="text-xs text-[#A196B5] flex items-center gap-1.5 mr-1">
            <Subtitles className="w-4 h-4 text-[#A855F7]" /> Subtitles:
          </span>
          <button
            onClick={() => setSelectedSubLang('off')}
            className={`px-3 py-1 rounded-full text-xs font-medium transition ${
              selectedSubLang === 'off'
                ? 'bg-[#7C3AED] text-[#F7F4FF]'
                : 'bg-white/[0.06] text-[#A196B5] hover:text-white'
            }`}
          >
            Off
          </button>
          {data.subtitles.map((sub) => (
            <button
              key={sub.id}
              onClick={() => setSelectedSubLang(sub.language)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition ${
                activeSubTrack?.language === sub.language && selectedSubLang !== 'off'
                  ? 'bg-[#7C3AED] text-[#F7F4FF]'
                  : 'bg-white/[0.06] text-[#A196B5] hover:text-white'
              }`}
            >
              {sub.label} ({sub.format})
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
