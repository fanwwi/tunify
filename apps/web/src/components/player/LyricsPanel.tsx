'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Music2, Languages, RotateCcw, Maximize2, Plus, X } from 'lucide-react';
import { usePlayerStore } from '@/store/player-store';
import { useAuthStore } from '@/store/auth-store';
import { useLocaleStore } from '@/store/locale-store';
import { apiFetch } from '@/lib/api';
import { getFriendlyMessage } from '@/lib/error-handler';
import { useToast } from '@/components/providers/ToastProvider';
import type { VideoLyricsPayload } from '@/types';

const LANG_OPTIONS = [
  { code: 'ky', label: 'Kyrgyz (Кыргызча)' },
  { code: 'kk', label: 'Kazakh (Қазақша)' },
  { code: 'ru', label: 'Russian (Русский)' },
  { code: 'en', label: 'English' },
];

export function LyricsPanel({
  videoId,
  title,
  artist,
  compact = false,
  onExpandFullScreen,
}: {
  videoId: string;
  title?: string;
  artist?: string;
  compact?: boolean;
  onExpandFullScreen?: () => void;
}) {
  const { currentTime, requestSeek } = usePlayerStore();
  const { user } = useAuthStore();
  const locale = useLocaleStore((s) => s.locale);
  const { toast, notifyError } = useToast();
  const queryClient = useQueryClient();

  const [selectedLangId, setSelectedLangId] = useState<string>('');
  const [manualScroll, setManualScroll] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitLang, setSubmitLang] = useState('ky');
  const [isTranslation, setIsTranslation] = useState(false);
  const [lyricsText, setLyricsText] = useState('');
  const [licenseNote, setLicenseNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  const queryParams = new URLSearchParams();
  if (title) queryParams.set('title', title);
  if (artist) queryParams.set('artist', artist);

  const { data, isLoading } = useQuery({
    queryKey: ['video-lyrics', videoId],
    queryFn: () =>
      apiFetch<VideoLyricsPayload>(
        `/lyrics/video/${videoId}${queryParams.toString() ? `?${queryParams.toString()}` : ''}`,
      ),
    enabled: Boolean(videoId),
  });

  useEffect(() => {
    setSelectedLangId('');
    setManualScroll(false);
  }, [videoId]);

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

  useEffect(() => {
    if (manualScroll || activeLineIndex < 0 || !activeLineRef.current) return;
    activeLineRef.current.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }, [activeLineIndex, manualScroll]);

  const handleSubmitLyrics = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lyricsText.trim()) return;
    setSubmitting(true);
    try {
      await apiFetch(`/lyrics/video/${videoId}`, {
        method: 'POST',
        body: JSON.stringify({
          language: submitLang,
          content: lyricsText,
          isTranslation,
          titleHint: title,
          artistHint: artist,
          licenseNote: licenseNote.trim() || undefined,
        }),
      });
      toast(
        user?.role === 'ADMIN'
          ? 'Authorized lyrics published!'
          : 'Lyrics submitted for licensing verification.',
        'success',
      );
      setShowSubmitModal(false);
      setLyricsText('');
      queryClient.invalidateQueries({ queryKey: ['video-lyrics', videoId] });
    } catch (err) {
      notifyError(err, 'lyrics');
    } finally {
      setSubmitting(false);
    }
  };

  const renderSubmitModal = () =>
    showSubmitModal && (
      <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="w-full max-w-lg rounded-2xl bg-[#171020] border border-white/10 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#F7F4FF]">Submit Authorized Lyrics (LRC / Plain)</h3>
              <p className="text-[11px] text-[#A196B5] mt-0.5">
                Supports Kyrgyz, Kazakh, Russian &amp; English with optional LRC timestamps (`[00:12.40]`).
              </p>
            </div>
            <button onClick={() => setShowSubmitModal(false)} className="text-[#A196B5] hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
          <form onSubmit={handleSubmitLyrics} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[#A196B5] mb-1">Language</label>
                <select
                  value={submitLang}
                  onChange={(e) => setSubmitLang(e.target.value)}
                  className="w-full rounded-xl bg-[#090710] border border-white/10 px-3 py-2 text-xs text-[#F7F4FF]"
                >
                  {LANG_OPTIONS.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <label className="flex items-center gap-2 text-xs text-[#D8B4FE] cursor-pointer pb-2">
                  <input
                    type="checkbox"
                    checked={isTranslation}
                    onChange={(e) => setIsTranslation(e.target.checked)}
                    className="accent-[#7C3AED]"
                  />
                  Mark as translation
                </label>
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-[#A196B5] mb-1">
                Lyrics Content (LRC timestamps supported)
              </label>
              <textarea
                rows={7}
                value={lyricsText}
                onChange={(e) => setLyricsText(e.target.value)}
                placeholder={'[00:10.00] First line of authorized lyrics\n[00:15.50] Second synchronized line...'}
                className="w-full rounded-xl bg-[#090710] border border-white/10 p-3 text-xs text-[#F7F4FF] font-mono"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] text-[#A196B5] mb-1">
                Rights / Attribution Note
              </label>
              <input
                type="text"
                value={licenseNote}
                onChange={(e) => setLicenseNote(e.target.value)}
                placeholder="e.g. Authorized by rights holder / Creative Commons / Public Domain"
                className="w-full rounded-xl bg-[#090710] border border-white/10 px-3 py-2 text-xs text-[#F7F4FF]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="px-4 py-2 rounded-xl text-xs text-[#A196B5] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-xl bg-[#7C3AED] hover:bg-[#A855F7] text-xs font-semibold text-white transition"
              >
                {submitting ? 'Submitting...' : 'Save Lyrics'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );

  if (isLoading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-16 text-sm text-[#A196B5]">
        Loading authorized lyrics...
      </div>
    );
  }

  if (!activeEntry) {
    return (
      <>
        <div className="flex-1 flex flex-col items-center justify-center py-12 px-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center mb-4">
            <Music2 className="w-6 h-6 text-[#A855F7]/80" />
          </div>
          <p className="text-base font-semibold text-[#F7F4FF]">
            {getFriendlyMessage('lyrics_unavailable', locale)}
          </p>
          <p className="text-xs text-[#A196B5] mt-1.5 max-w-xs leading-relaxed">
            TUNIFY only displays licensed or rights-holder-authorized lyrics (supporting Kyrgyz,
            Kazakh, Russian, and English with LRC sync).
          </p>
          {user && (
            <button
              onClick={() => setShowSubmitModal(true)}
              className="mt-4 px-3.5 py-2 rounded-xl bg-[#7C3AED]/20 hover:bg-[#7C3AED]/30 border border-[#7C3AED]/40 text-xs font-medium text-[#D8B4FE] inline-flex items-center gap-1.5 transition"
            >
              <Plus className="w-3.5 h-3.5" /> Submit Authorized Lyrics
            </button>
          )}
        </div>
        {renderSubmitModal()}
      </>
    );
  }

  const isSynced = activeEntry.lines.length > 0;

  return (
    <>
      <div className="flex flex-col h-full min-h-0">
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
                {entry.isTranslation ? ' • Translation' : ''}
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
            {user && (
              <button
                onClick={() => setShowSubmitModal(true)}
                title="Add translation or language"
                className="p-1.5 rounded-lg text-[#A196B5] hover:text-[#D8B4FE] hover:bg-white/10 transition"
              >
                <Plus className="w-3.5 h-3.5" />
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
                      {line.words.map((w, wi) => (
                        <span
                          key={wi}
                          className={
                            currentMs >= w.startMs
                              ? 'text-[#A855F7] transition-colors'
                              : 'text-[#F7F4FF]/60'
                          }
                        >
                          {w.text}
                        </span>
                      ))}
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
      {renderSubmitModal()}
    </>
  );
}
