'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Music2, Languages, RotateCcw, Maximize2 } from 'lucide-react';
import { usePlayerStore } from '@/store/player-store';
import { apiFetch } from '@/lib/api';
import type { TrackLyricsPayload } from '@/types';

export function LyricsPanel({
  trackId,
  compact = false,
  onExpandFullScreen,
}: {
  trackId: string;
  compact?: boolean;
  onExpandFullScreen?: () => void;
}) {
  const { currentTime, requestSeek } = usePlayerStore();
  const [selectedLangId, setSelectedLangId] = useState<string>('');
  const [manualScroll, setManualScroll] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['track-lyrics', trackId],
    queryFn: () => apiFetch<TrackLyricsPayload>(`/lyrics/track/${trackId}`),
    enabled: Boolean(trackId),
  });

  useEffect(() => {
    setSelectedLangId('');
    setManualScroll(false);
  }, [trackId]);

  const activeEntry = useMemo(() => {
    if (!data?.lyrics?.length) return null;
    if (selectedLangId) {
      return data.lyrics.find((l) => l.id === selectedLangId) || data.lyrics[0];
    }
    return data.lyrics[0];
  }, [data, selectedLangId]);

  const currentMs = Math.round(currentTime * 1000);

  const activeLineIndex = useMemo(() => {
    if (!activeEntry?.lines?.length) return -1;
    let idx = -1;
    for (let i = 0; i < activeEntry.lines.length; i++) {
      if (currentMs >= activeEntry.lines[i].timeMs) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [activeEntry, currentMs]);

  // Smooth auto-scroll to active line unless user scrolled manually
  useEffect(() => {
    if (manualScroll || activeLineIndex < 0 || !activeLineRef.current) return;
    activeLineRef.current.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }, [activeLineIndex, manualScroll]);

  if (isLoading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-16 text-sm text-[#A196B5]">
        Loading lyrics...
      </div>
    );
  }

  if (!activeEntry) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-16 px-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center mb-4">
          <Music2 className="w-6 h-6 text-[#A855F7]/70" />
        </div>
        <p className="text-base font-semibold text-[#F7F4FF]">
          Lyrics aren&apos;t available yet.
        </p>
        <p className="text-xs text-[#A196B5] mt-1.5 max-w-xs leading-relaxed">
          TUNIFY only displays authorized, artist-submitted, or licensed lyrics. Artists can add
          synchronized LRC lyrics via Artist Studio.
        </p>
      </div>
    );
  }

  const isSynced = activeEntry.lines.length > 0;

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Language / Translation switcher & Fullscreen button */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-2 border-b border-white/[0.07]">
        <div className="flex flex-wrap items-center gap-1.5">
          <Languages className="w-3.5 h-3.5 text-[#A855F7] mr-1" />
          {data?.lyrics.map((entry) => (
            <button
              key={entry.id}
              onClick={() => {
                setSelectedLangId(entry.id);
                setManualScroll(false);
              }}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition ${
                activeEntry.id === entry.id
                  ? 'bg-[#7C3AED] text-[#F7F4FF]'
                  : 'bg-white/[0.06] text-[#A196B5] hover:text-white'
              }`}
            >
              {entry.label}
              {entry.isTranslation ? ' (Translated)' : ''}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {manualScroll && isSynced && (
            <button
              onClick={() => setManualScroll(false)}
              className="px-2.5 py-1 rounded-full bg-[#7C3AED]/20 text-[#A855F7] text-[11px] font-medium flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" /> Sync
            </button>
          )}
          {onExpandFullScreen && (
            <button
              onClick={onExpandFullScreen}
              title="Fullscreen Lyrics"
              className="p-1.5 rounded-lg text-[#A196B5] hover:text-white hover:bg-white/10 transition"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Synchronized or Plain Lyrics Body */}
      <div
        ref={containerRef}
        onWheel={() => setManualScroll(true)}
        onTouchMove={() => setManualScroll(true)}
        className="flex-1 overflow-y-auto space-y-3 py-6 pr-2 scroll-smooth"
      >
        {isSynced ? (
          activeEntry.lines.map((line, idx) => {
            const isActive = idx === activeLineIndex;
            const isPast = idx < activeLineIndex;
            return (
              <button
                key={`${line.timeMs}-${idx}`}
                ref={isActive ? activeLineRef : null}
                onClick={() => {
                  requestSeek(line.timeMs / 1000);
                  setManualScroll(false);
                }}
                className={`block w-full text-left transition-all duration-300 leading-snug rounded-xl px-2 py-1 hover:bg-white/[0.04] ${
                  compact ? 'text-base sm:text-lg' : 'text-xl sm:text-2xl md:text-3xl'
                } ${
                  isActive
                    ? 'text-[#F7F4FF] font-bold scale-[1.01] origin-left'
                    : isPast
                      ? 'text-[#A196B5]/55 font-medium'
                      : 'text-[#A196B5]/85 font-medium'
                }`}
              >
                {line.words && line.words.length > 0 && isActive ? (
                  <span className="inline-flex flex-wrap gap-x-1.5">
                    {line.words.map((w, wi) => {
                      const wordLit = currentMs >= w.startMs;
                      return (
                        <span
                          key={wi}
                          className={
                            wordLit ? 'text-[#A855F7] transition-colors' : 'text-[#F7F4FF]/60'
                          }
                        >
                          {w.text}
                        </span>
                      );
                    })}
                  </span>
                ) : (
                  line.text
                )}
              </button>
            );
          })
        ) : (
          <div
            className={`whitespace-pre-line leading-relaxed text-[#F7F4FF]/90 ${
              compact ? 'text-sm' : 'text-lg sm:text-xl'
            }`}
          >
            {activeEntry.content}
          </div>
        )}

        <p className="pt-8 text-[11px] text-[#A196B5]/70 border-t border-white/[0.06]">
          {activeEntry.attribution}
        </p>
      </div>
    </div>
  );
}
