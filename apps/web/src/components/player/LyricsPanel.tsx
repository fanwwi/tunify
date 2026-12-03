'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Languages,
  RotateCcw,
  Maximize2,
  Plus,
  X,
  Sparkles,
  Pencil,
  Clock,
  CheckCircle2,
  Radio,
} from 'lucide-react';
import { usePlayerStore } from '@/store/player-store';
import { useAuthStore } from '@/store/auth-store';
import { ApiError, apiFetch } from '@/lib/api';
import { useToast } from '@/components/providers/ToastProvider';
import { FrequencyVisualizer } from '@/components/brand/TunifyBrand';
import type { SyncedLyricLine, VideoLyricsEntry, VideoLyricsPayload } from '@/types';

const LANG_OPTIONS = [
  { code: 'ky', label: 'Кыргызча' },
  { code: 'kk', label: 'Қазақша' },
  { code: 'ru', label: 'Русский' },
  { code: 'en', label: 'English' },
  { code: 'tr', label: 'Türkçe' },
  { code: 'uz', label: 'Oʻzbekcha' },
  { code: 'ko', label: '한국어' },
  { code: 'ja', label: '日本語' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
];

function formatLrcTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const wholeSec = Math.floor(rem);
  const hundredths = Math.floor((rem - wholeSec) * 100);
  return `[${String(mins).padStart(2, '0')}:${String(wholeSec).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}]`;
}

function parseClientLrc(raw: string): SyncedLyricLine[] {
  const rows = raw.split(/\r?\n/);
  const lines: SyncedLyricLine[] = [];
  const lineRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const row of rows) {
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    lineRegex.lastIndex = 0;
    while ((match = lineRegex.exec(row)) !== null) {
      const m = parseInt(match[1], 10) || 0;
      const s = parseInt(match[2], 10) || 0;
      const frac = match[3] ? parseInt(match[3].slice(0, 3).padEnd(3, '0'), 10) || 0 : 0;
      timestamps.push(m * 60_000 + s * 1000 + frac);
    }
    if (timestamps.length === 0) continue;
    const text = row.replace(lineRegex, '').trim();
    if (!text) continue;
    for (const timeMs of timestamps) {
      lines.push({ timeMs, text });
    }
  }

  lines.sort((a, b) => a.timeMs - b.timeMs);
  for (let i = 0; i < lines.length - 1; i++) {
    lines[i].endMs = lines[i + 1].timeMs;
  }
  return lines;
}

/**
 * Generates smooth proportional line timings for plain-text lyrics so every song
 * flows alive in rhythm even when the author did not include LRC timestamps.
 */
function buildAutoFlowLines(content: string, durationSec: number): SyncedLyricLine[] {
  const rawLines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length === 0) return [];

  const totalMs = Math.max(durationSec > 10 ? durationSec : 200, 30) * 1000;
  const introMs = Math.min(Math.round(totalMs * 0.06), 14_000);
  const outroMs = Math.min(Math.round(totalMs * 0.05), 12_000);
  const usableMs = Math.max(totalMs - introMs - outroMs, rawLines.length * 1500);

  const weights = rawLines.map((line) => Math.max(line.length, 14) + 12);
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  let cursor = introMs;
  return rawLines.map((text, idx) => {
    const span = Math.round((weights[idx] / totalWeight) * usableMs);
    const timeMs = cursor;
    const endMs = idx === rawLines.length - 1 ? totalMs - outroMs : cursor + span;
    cursor = endMs;
    return { timeMs, endMs, text };
  });
}

function BeatDots({ playing }: { playing: boolean }) {
  return (
    <div
      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/[0.045] backdrop-blur-md shadow-[0_0_24px_-8px_rgba(168,85,247,0.7)]"
      aria-label="Instrumental beat"
    >
      <span
        className={`w-2 h-2 rounded-full bg-[#D8B4FE] shadow-[0_0_12px_rgba(216,180,254,0.9)] animate-beat-dot-1 ${
          playing ? '' : 'anim-paused'
        }`}
      />
      <span
        className={`w-2 h-2 rounded-full bg-[#A855F7] shadow-[0_0_12px_rgba(168,85,247,0.9)] animate-beat-dot-2 ${
          playing ? '' : 'anim-paused'
        }`}
      />
      <span
        className={`w-2 h-2 rounded-full bg-[#D8B4FE] shadow-[0_0_12px_rgba(216,180,254,0.9)] animate-beat-dot-3 ${
          playing ? '' : 'anim-paused'
        }`}
      />
    </div>
  );
}

export function LyricsPanel({
  videoId,
  title,
  artist,
  compact = false,
  variant,
  onExpandFullScreen,
}: {
  videoId: string;
  title?: string;
  artist?: string;
  compact?: boolean;
  variant?: 'default' | 'cinema' | 'compact';
  onExpandFullScreen?: () => void;
}) {
  const mode = variant || (compact ? 'compact' : 'default');
  const isCinema = mode === 'cinema';
  const isCompact = mode === 'compact';

  const { currentSong, isPlaying, currentTime, duration, requestSeek } = usePlayerStore();
  const { user } = useAuthStore();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [selectedLangId, setSelectedLangId] = useState<string>('');
  const [manualScroll, setManualScroll] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitLang, setSubmitLang] = useState('en');
  const [isTranslation, setIsTranslation] = useState(false);
  const [lyricsText, setLyricsText] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [localFallbackEntry, setLocalFallbackEntry] = useState<VideoLyricsEntry | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const manualScrollTimerRef = useRef<number | null>(null);

  const isThisTrackActive = currentSong?.videoId === videoId;
  const isThisTrackPlaying = isThisTrackActive && isPlaying;
  const trackDurationSec =
    (isThisTrackActive ? duration || currentSong?.durationSec : 0) || 200;

  // Smooth 60fps interpolated playback clock for liquid rhythm sync
  const syncBaseTimeRef = useRef<number>(isThisTrackActive ? currentTime * 1000 : 0);
  const syncBasePerfRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : 0);
  const [smoothMs, setSmoothMs] = useState<number>(isThisTrackActive ? currentTime * 1000 : 0);

  useEffect(() => {
    const nextMs = isThisTrackActive ? currentTime * 1000 : 0;
    syncBaseTimeRef.current = nextMs;
    syncBasePerfRef.current = performance.now();
    setSmoothMs(nextMs);
  }, [currentTime, isThisTrackActive, videoId]);

  useEffect(() => {
    if (!isThisTrackPlaying) return;
    let rafId = 0;
    const tick = (now: number) => {
      const elapsed = Math.min(Math.max(0, now - syncBasePerfRef.current), 1400);
      setSmoothMs(syncBaseTimeRef.current + elapsed);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isThisTrackPlaying]);

  const { data, isLoading } = useQuery({
    queryKey: ['video-lyrics', videoId],
    queryFn: () => {
      const params = new URLSearchParams();
      if (title) params.set('title', title);
      if (artist) params.set('artist', artist);
      params.set('_t', String(Date.now()));
      return apiFetch<VideoLyricsPayload>(`/lyrics/video/${videoId}?${params.toString()}`, {
        cache: 'no-store',
      });
    },
    enabled: Boolean(videoId),
    staleTime: 15_000,
  });

  useEffect(() => {
    setSelectedLangId('');
    setManualScroll(false);
    setLocalFallbackEntry(null);
  }, [videoId]);

  useEffect(() => {
    return () => {
      if (manualScrollTimerRef.current) {
        window.clearTimeout(manualScrollTimerRef.current);
      }
    };
  }, []);

  const allEntries: VideoLyricsEntry[] = useMemo(() => {
    const serverEntries = data?.lyrics || [];
    if (serverEntries.length > 0) return serverEntries;
    return localFallbackEntry ? [localFallbackEntry] : [];
  }, [data, localFallbackEntry]);

  const activeEntry: VideoLyricsEntry | null = useMemo(() => {
    if (!allEntries.length) return null;
    if (selectedLangId) {
      return allEntries.find((l) => l.id === selectedLangId) || allEntries[0];
    }
    return allEntries[0];
  }, [allEntries, selectedLangId]);

  const parsedClientLines = useMemo(() => {
    if (!activeEntry) return [];
    if (activeEntry.lines && activeEntry.lines.length > 0) return activeEntry.lines;
    return parseClientLrc(activeEntry.content || '');
  }, [activeEntry]);

  const hasExactTimestamps = parsedClientLines.length > 0;

  const effectiveLines: SyncedLyricLine[] = useMemo(() => {
    if (!activeEntry) return [];
    if (parsedClientLines.length > 0) return parsedClientLines;
    return buildAutoFlowLines(activeEntry.content, trackDurationSec);
  }, [activeEntry, parsedClientLines, trackDurationSec]);

  const activeLineIndex = useMemo(() => {
    if (!effectiveLines.length || !isThisTrackActive) return -1;
    let idx = -1;
    for (let i = 0; i < effectiveLines.length; i++) {
      if (smoothMs >= effectiveLines[i].timeMs) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [effectiveLines, isThisTrackActive, smoothMs]);

  const activeLineProgressPct = useMemo(() => {
    if (activeLineIndex < 0 || !effectiveLines[activeLineIndex]) return 100;
    const line = effectiveLines[activeLineIndex];
    const nextLine = effectiveLines[activeLineIndex + 1];
    const startMs = line.timeMs;
    const endMs =
      line.endMs && line.endMs > startMs
        ? line.endMs
        : nextLine && nextLine.timeMs > startMs
          ? nextLine.timeMs
          : startMs + 4200;
    const span = Math.max(endMs - startMs, 600);
    const pct = ((smoothMs - startMs) / span) * 100;
    return Math.min(100, Math.max(8, pct));
  }, [activeLineIndex, effectiveLines, smoothMs]);

  // Show glowing beat dots before the first line starts or during long instrumental breaks
  const showIntroBeat =
    isThisTrackActive &&
    effectiveLines.length > 0 &&
    activeLineIndex === -1 &&
    smoothMs < effectiveLines[0].timeMs;

  const isLongInstrumentalGap = useMemo(() => {
    if (!isThisTrackActive || activeLineIndex < 0) return false;
    const cur = effectiveLines[activeLineIndex];
    const next = effectiveLines[activeLineIndex + 1];
    if (!cur || !next) return false;
    const gap = next.timeMs - cur.timeMs;
    return gap >= 8000 && smoothMs - cur.timeMs >= 4500;
  }, [isThisTrackActive, activeLineIndex, effectiveLines, smoothMs]);

  // Smoothly keep the active line centered inside the lyrics container
  useEffect(() => {
    if (manualScroll || activeLineIndex < 0 || !activeLineRef.current || !containerRef.current) {
      return;
    }
    const container = containerRef.current;
    const el = activeLineRef.current;
    const targetTop =
      el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth',
    });
  }, [activeLineIndex, manualScroll]);

  const handleManualScroll = () => {
    setManualScroll(true);
    if (manualScrollTimerRef.current) {
      window.clearTimeout(manualScrollTimerRef.current);
    }
    // Automatically re-engage live sync after 7 seconds of idle browsing
    manualScrollTimerRef.current = window.setTimeout(() => {
      setManualScroll(false);
    }, 7000);
  };

  const openAddModal = (prefill?: VideoLyricsEntry | null) => {
    setSubmitError(null);
    if (prefill) {
      const validCode = LANG_OPTIONS.some((l) => l.code === prefill.language)
        ? prefill.language
        : 'en';
      setSubmitLang(validCode);
      setIsTranslation(Boolean(prefill.isTranslation));
      setLyricsText(prefill.content || '');
    } else {
      setIsTranslation(false);
      setLyricsText('');
    }
    setShowSubmitModal(true);
  };

  const handleInsertCurrentTimestamp = () => {
    const stamp = `${formatLrcTimestamp(isThisTrackActive ? currentTime : 0)} `;
    const el = textareaRef.current;
    if (!el) {
      setLyricsText((prev) => `${prev}${prev && !prev.endsWith('\n') ? '\n' : ''}${stamp}`);
      return;
    }
    const start = el.selectionStart ?? lyricsText.length;
    const end = el.selectionEnd ?? lyricsText.length;
    const before = lyricsText.slice(0, start);
    const after = lyricsText.slice(end);
    const prefix = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
    const updated = `${before}${prefix}${stamp}${after}`;
    setLyricsText(updated);
    const nextCursor = before.length + prefix.length + stamp.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const handleSubmitLyrics = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = lyricsText.trim();
    if (!trimmed) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      const saved = await apiFetch<{
        id?: string;
        language?: string;
        label?: string;
        format?: 'PLAIN' | 'LRC' | 'WORD_TIMED';
        content?: string;
        linesJson?: SyncedLyricLine[] | null;
        isTranslation?: boolean;
        sourceProvider?: string;
        attribution?: string;
        payload?: VideoLyricsPayload;
      }>(`/lyrics/video/${videoId}`, {
        method: 'POST',
        body: JSON.stringify({
          language: submitLang,
          content: trimmed,
          isTranslation,
          titleHint: title || undefined,
          artistHint: artist || undefined,
        }),
      });

      const localLines =
        Array.isArray(saved?.linesJson) && saved.linesJson.length > 0
          ? saved.linesJson
          : parseClientLrc(trimmed);
      const fallbackEntry: VideoLyricsEntry = {
        id: saved?.id || `local-${videoId}-${Date.now()}`,
        language: saved?.language || submitLang,
        label:
          saved?.label ||
          LANG_OPTIONS.find((l) => l.code === submitLang)?.label ||
          submitLang.toUpperCase(),
        format: saved?.format || (localLines.length > 0 ? 'LRC' : 'PLAIN'),
        content: saved?.content || trimmed,
        lines: localLines,
        isTranslation: Boolean(saved?.isTranslation ?? isTranslation),
        sourceProvider: saved?.sourceProvider || 'community_published',
        attribution: saved?.attribution || 'Synced lyrics on TUNIFY',
      };

      setLocalFallbackEntry(fallbackEntry);

      if (saved?.payload?.lyrics && saved.payload.lyrics.length > 0) {
        queryClient.setQueryData(['video-lyrics', videoId], saved.payload);
      } else {
        queryClient.setQueryData<VideoLyricsPayload>(['video-lyrics', videoId], (prev) => {
          const existing = (prev?.lyrics || []).filter(
            (item) =>
              item.id !== fallbackEntry.id &&
              !(
                item.language === fallbackEntry.language &&
                item.isTranslation === fallbackEntry.isTranslation
              ) &&
              item.sourceProvider !== 'lrclib',
          );
          return {
            videoId,
            available: true,
            hasLyrics: true,
            supportedLanguages: prev?.supportedLanguages || [],
            lyrics: [fallbackEntry, ...existing],
            unavailableReason: null,
          };
        });
      }

      toast('Lyrics published live!', 'success');
      setShowSubmitModal(false);
      setLyricsText('');
      setSelectedLangId(fallbackEntry.id);
      setManualScroll(false);
      if (!saved?.payload?.lyrics?.length) {
        void queryClient.invalidateQueries({ queryKey: ['video-lyrics', videoId] });
      }
    } catch (err) {
      let msg = 'Could not save lyrics. Please try again.';
      if (err instanceof ApiError) {
        if (err.status === 401) {
          msg = 'Please sign in again to save lyrics (session expired).';
        } else if (err.message) {
          msg = err.message;
        }
      } else if (err instanceof Error && err.message) {
        msg = err.message;
      }
      setSubmitError(msg);
      toast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const renderSubmitModal = () => {
    if (!showSubmitModal || typeof document === 'undefined') return null;
    return createPortal(
      <div
        className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
        onClick={() => setShowSubmitModal(false)}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-lg my-auto rounded-3xl bg-[#140D22]/98 border border-white/10 p-5 sm:p-6 space-y-4 shadow-[0_24px_80px_-12px_rgba(124,58,237,0.55)]"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold mb-1.5">
                <CheckCircle2 className="w-3 h-3" />
                <span>Publishes instantly</span>
              </div>
              <h3 className="text-base font-bold text-[#F7F4FF]">
                {activeEntry ? 'Add or Update Lyrics' : 'Add Live Lyrics'}
              </h3>
              <p className="text-[11px] text-[#A196B5] mt-0.5">
                Paste plain text or LRC timestamps (<code className="text-[#D8B4FE]">[00:12.40]</code>). Syncs automatically with the song.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSubmitModal(false)}
              className="p-1.5 rounded-full text-[#A196B5] hover:text-white hover:bg-white/10 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {submitError && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-200">
              {submitError}
            </div>
          )}

          <form onSubmit={handleSubmitLyrics} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#A196B5] mb-1">
                  Language
                </label>
                <select
                  value={submitLang}
                  onChange={(e) => setSubmitLang(e.target.value)}
                  className="w-full rounded-xl bg-white/[0.05] border border-white/10 px-3 py-2 text-xs text-[#F7F4FF] focus:outline-none focus:border-[#A855F7]/60"
                >
                  {LANG_OPTIONS.map((l) => (
                    <option key={l.code} value={l.code} className="bg-[#140D22]">
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <label className="flex items-center gap-2 text-xs text-[#D8B4FE] cursor-pointer pb-2 select-none">
                  <input
                    type="checkbox"
                    checked={isTranslation}
                    onChange={(e) => setIsTranslation(e.target.checked)}
                    className="accent-[#A855F7] rounded"
                  />
                  <span>Translation</span>
                </label>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="text-[11px] font-medium text-[#A196B5]">
                  Lyrics Text
                </label>
                {isThisTrackActive && (
                  <button
                    type="button"
                    onClick={handleInsertCurrentTimestamp}
                    className="px-2.5 py-1 rounded-full bg-[#7C3AED]/25 hover:bg-[#7C3AED]/40 text-[10px] font-semibold text-[#E9D5FF] inline-flex items-center gap-1 transition"
                  >
                    <Clock className="w-3 h-3" />
                    <span>Stamp {formatLrcTimestamp(currentTime)}</span>
                  </button>
                )}
              </div>
              <textarea
                ref={textareaRef}
                rows={9}
                value={lyricsText}
                onChange={(e) => setLyricsText(e.target.value)}
                placeholder={
                  '[00:12.40] Первая строка в ритм музыке...\n[00:17.20] Вторая строка с живой подсветкой...\n\n(Можно вставить и обычный текст без таймкодов — он тоже оживёт в ритм треку)'
                }
                className="w-full rounded-2xl bg-[#090710]/90 border border-white/10 p-3.5 text-xs text-[#F7F4FF] placeholder-[#A196B5]/45 font-mono leading-relaxed focus:outline-none focus:border-[#A855F7]/60 resize-y"
                required
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="px-4 py-2 rounded-full text-xs font-medium text-[#A196B5] hover:text-white transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#A855F7] hover:brightness-110 text-xs font-semibold text-white transition tunify-btn-glow disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{submitting ? 'Publishing...' : 'Publish Lyrics'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>,
      document.body,
    );
  };

  if (isLoading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 py-16">
        <BeatDots playing />
        <p className="text-xs font-medium text-[#A196B5]/80 tracking-wide">
          Syncing lyrics...
        </p>
      </div>
    );
  }

  if (!activeEntry) {
    return (
      <>
        <div className="flex-1 flex flex-col items-center justify-center py-10 px-6 text-center relative">
          {/* Ambient glow orb behind empty state */}
          <div
            className={`pointer-events-none w-44 h-44 rounded-full blur-[70px] opacity-35 absolute ${
              isThisTrackPlaying ? 'animate-rhythm-halo' : ''
            }`}
            style={{
              background:
                'radial-gradient(circle, rgba(168,85,247,0.85) 0%, rgba(236,72,153,0.35) 55%, transparent 75%)',
            }}
          />

          <div className="relative z-10 flex flex-col items-center max-w-sm">
            <div className="w-16 h-16 rounded-2xl bg-white/[0.05] backdrop-blur-xl border border-white/10 flex items-center justify-center mb-4 shadow-[0_0_36px_-8px_rgba(168,85,247,0.65)]">
              <FrequencyVisualizer playing={isThisTrackPlaying} bars={5} height={24} />
            </div>

            <p className="text-lg sm:text-xl font-bold text-[#F7F4FF] tracking-tight">
              No lyrics yet for this track
            </p>
            <p className="text-xs sm:text-sm text-[#A196B5] mt-2 leading-relaxed">
              Add lyrics with or without LRC timestamps — they publish immediately and flow live in rhythm with the music.
            </p>

            {user ? (
              <button
                type="button"
                onClick={() => openAddModal(null)}
                className="mt-5 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#A855F7] hover:brightness-110 text-xs font-semibold text-white inline-flex items-center gap-2 transition tunify-btn-glow"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Add Lyrics Instantly</span>
              </button>
            ) : (
              <Link
                href="/login"
                className="mt-5 px-5 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-[#E9D5FF] inline-flex items-center gap-2 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Sign in to add lyrics</span>
              </Link>
            )}
          </div>
        </div>
        {renderSubmitModal()}
      </>
    );
  }

  return (
    <>
      <div className="flex flex-col h-full min-h-0">
        {/* Sleek Top Control Strip */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 shrink-0 ${
            isCinema ? 'pb-3 px-1' : 'pb-3 mb-1 border-b border-white/[0.07]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.05] text-[10px] font-semibold uppercase tracking-wider text-[#D8B4FE]">
              <Radio
                className={`w-3 h-3 ${
                  isThisTrackPlaying ? 'text-[#A855F7] animate-pulse' : 'text-[#A196B5]'
                }`}
              />
              <span>{hasExactTimestamps ? 'Live Sync' : 'Auto Flow'}</span>
            </span>

            {allEntries.length > 1 && (
              <div className="flex flex-wrap items-center gap-1">
                <Languages className="w-3.5 h-3.5 text-[#A196B5] ml-1" />
                {allEntries.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      setSelectedLangId(entry.id);
                      setManualScroll(false);
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition ${
                      activeEntry.id === entry.id
                        ? 'bg-[#7C3AED] text-[#F7F4FF] shadow-[0_0_18px_-4px_rgba(168,85,247,0.8)]'
                        : 'bg-white/[0.06] text-[#A196B5] hover:text-white'
                    }`}
                  >
                    {entry.label}
                    {entry.isTranslation ? ' · TR' : ''}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1">
            {manualScroll && isThisTrackActive && (
              <button
                type="button"
                onClick={() => setManualScroll(false)}
                className="px-2.5 py-1 rounded-full bg-[#7C3AED]/25 hover:bg-[#7C3AED]/40 text-[#E9D5FF] text-[11px] font-semibold inline-flex items-center gap-1 transition"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Sync</span>
              </button>
            )}
            {user && (
              <>
                <button
                  type="button"
                  onClick={() => openAddModal(activeEntry)}
                  title="Edit lyrics"
                  className="px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-[#D8B4FE] inline-flex items-center gap-1 transition"
                >
                  <Pencil className="w-3 h-3" />
                  <span className="hidden sm:inline">Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAddModal(null)}
                  title="Add another language"
                  className="p-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[#A196B5] hover:text-[#F7F4FF] transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            {onExpandFullScreen && (
              <button
                type="button"
                onClick={onExpandFullScreen}
                title="Fullscreen Lyrics"
                className="p-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[#A196B5] hover:text-white transition"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Living Lyrics Scroll Stage */}
        <div
          ref={containerRef}
          onWheel={handleManualScroll}
          onTouchMove={handleManualScroll}
          className={`relative flex-1 min-h-0 overflow-y-auto no-scrollbar lyrics-fade-mask scroll-smooth ${
            isCinema
              ? 'space-y-5 py-10 px-2 sm:px-4'
              : isCompact
                ? 'space-y-3 py-6 px-1'
                : 'space-y-4 py-8 px-2'
          }`}
        >
          {showIntroBeat && (
            <div className="pb-2">
              <BeatDots playing={isThisTrackPlaying} />
            </div>
          )}

          {effectiveLines.map((line, idx) => {
            const isActive = idx === activeLineIndex;
            const isPast = activeLineIndex >= 0 && idx < activeLineIndex;
            const distance = activeLineIndex >= 0 ? Math.abs(idx - activeLineIndex) : 0;

            const sizeClass = isCinema
              ? 'text-2xl sm:text-3xl xl:text-[34px] leading-[1.3]'
              : isCompact
                ? 'text-base sm:text-lg leading-snug'
                : 'text-xl sm:text-2xl leading-snug';

            let visualStateClass = 'text-[#E9D5FF]/70 font-semibold';
            if (isActive) {
              visualStateClass = `text-[#FFFFFF] font-extrabold tracking-tight scale-[1.02] origin-left ${
                isThisTrackPlaying ? 'animate-lyric-glow' : ''
              }`;
            } else if (activeLineIndex < 0) {
              visualStateClass = 'text-[#F7F4FF]/85 hover:text-[#FFFFFF] font-semibold';
            } else if (distance === 1) {
              visualStateClass = isPast
                ? 'text-[#C4B5FD]/50 hover:text-[#F7F4FF]/95 font-semibold'
                : 'text-[#E9D5FF]/68 hover:text-[#F7F4FF] font-semibold';
            } else if (distance === 2) {
              visualStateClass = `text-[#B8A8D4]/38 hover:text-[#F7F4FF]/95 hover:blur-none font-medium ${
                isCinema ? 'blur-[0.35px]' : ''
              }`;
            } else {
              visualStateClass = `text-[#A196B5]/28 hover:text-[#F7F4FF]/90 hover:blur-none font-medium ${
                isCinema ? 'blur-[0.75px]' : ''
              }`;
            }

            const hasWords = Boolean(line.words && line.words.length > 0);

            return (
              <React.Fragment key={`${line.timeMs}-${idx}`}>
                <button
                  type="button"
                  ref={isActive ? activeLineRef : null}
                  onClick={() => {
                    if (isThisTrackActive) {
                      requestSeek(line.timeMs / 1000);
                      setManualScroll(false);
                    }
                  }}
                  className={`group relative block w-full text-left transition-all duration-500 ease-out rounded-2xl px-3 py-1.5 hover:bg-white/[0.045] ${sizeClass} ${visualStateClass}`}
                >
                  {/* Subtle glowing rhythm indicator bar on active line */}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className={`absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-gradient-to-b from-[#E9D5FF] via-[#A855F7] to-[#EC4899] shadow-[0_0_14px_rgba(192,132,252,0.95)] ${
                        isThisTrackPlaying ? 'animate-rhythm-halo' : ''
                      }`}
                    />
                  )}

                  <span className={isActive ? 'block pl-2.5' : 'block'}>
                    {hasWords && isActive ? (
                      <span className="inline-flex flex-wrap gap-x-2">
                        {line.words!.map((w, wi) => {
                          const wordActive = smoothMs >= w.startMs;
                          const wordCurrent =
                            wordActive && (w.endMs ? smoothMs <= w.endMs + 120 : true);
                          return (
                            <span
                              key={wi}
                              className={`inline-block transition-all duration-200 ${
                                wordActive
                                  ? `text-[#FFFFFF] ${wordCurrent ? '-translate-y-[1px]' : ''}`
                                  : 'text-[#F7F4FF]/40'
                              }`}
                              style={
                                wordActive
                                  ? {
                                      textShadow:
                                        '0 0 22px rgba(216,180,254,0.85), 0 0 40px rgba(168,85,247,0.55)',
                                    }
                                  : undefined
                              }
                            >
                              {w.text}
                            </span>
                          );
                        })}
                      </span>
                    ) : isActive ? (
                      <span className="block space-y-1.5">
                        <span
                          className="block text-[#FFFFFF]"
                          style={{
                            textShadow:
                              '0 0 22px rgba(216,180,254,0.85), 0 0 44px rgba(168,85,247,0.52)',
                          }}
                        >
                          {line.text}
                        </span>
                        <span className="block h-[2.5px] w-full max-w-[260px] rounded-full bg-white/[0.1] overflow-hidden">
                          <span
                            className="block h-full rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C084FC] to-[#FFFFFF] shadow-[0_0_12px_rgba(216,180,254,0.95)]"
                            style={{ width: `${activeLineProgressPct.toFixed(1)}%` }}
                          />
                        </span>
                      </span>
                    ) : (
                      line.text
                    )}
                  </span>
                </button>

                {isActive && isLongInstrumentalGap && (
                  <div className="pl-3 pt-1">
                    <BeatDots playing={isThisTrackPlaying} />
                  </div>
                )}
              </React.Fragment>
            );
          })}

          <div className="pt-10 px-3 flex items-center justify-between gap-2 text-[11px] text-[#A196B5]/55">
            <span>{activeEntry.attribution || 'TUNIFY Live Lyrics'}</span>
            <span>{activeEntry.label}</span>
          </div>
        </div>
      </div>

      {renderSubmitModal()}
    </>
  );
}
