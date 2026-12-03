'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Shuffle, Loader2, ArrowRight } from 'lucide-react';
import { usePlayerStore } from '@/store/player-store';
import { useLocaleStore } from '@/store/locale-store';
import { useToast } from '@/components/providers/ToastProvider';
import { getFriendlyMessage } from '@/lib/error-handler';
import type { SmartShuffleMode } from '@/types';

const QUICK_MODES: Array<{ id: SmartShuffleMode; label: string }> = [
  { id: 'my_taste', label: 'My Taste' },
  { id: 'discover', label: 'Discover' },
  { id: 'global_hits', label: 'Global Hits' },
  { id: 'regional_mix', label: 'Regional Mix' },
  { id: 'kyrgyz_mix', label: 'Kyrgyz Mix' },
  { id: 'kazakh_mix', label: 'Kazakh Mix' },
  { id: 'genre_mix', label: 'Genre Mix' },
  { id: 'favorites_mix', label: 'Favorites Mix' },
];

export function SmartShuffleLauncher({ compact = false }: { compact?: boolean }) {
  const { startSmartShuffle, smartShuffleLoading, smartShuffleMode } = usePlayerStore();
  const locale = useLocaleStore((s) => s.locale);
  const { toast } = useToast();
  const [selectedMode, setSelectedMode] = useState<SmartShuffleMode>(smartShuffleMode || 'my_taste');
  const [selectedGenre, setSelectedGenre] = useState('Pop');

  const handleLaunch = async (modeOverride?: SmartShuffleMode) => {
    const mode = modeOverride || selectedMode;
    setSelectedMode(mode);
    const res = await startSmartShuffle(mode, mode === 'genre_mix' ? selectedGenre : undefined);
    if (!res.ok) {
      toast(getFriendlyMessage('recommendations', locale), 'info');
    } else {
      toast(`Smart Shuffle (${QUICK_MODES.find((m) => m.id === mode)?.label}) playing!`, 'success');
    }
  };

  return (
    <section
      className={`relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#23123A]/90 via-[#150E22]/90 to-[#100A19]/90 tunify-glow-soft ${
        compact ? 'p-4 min-[360px]:p-5 md:p-6' : 'p-4 min-[360px]:p-6 md:p-8'
      }`}
    >
      {/* Ambient Neon Glow */}
      <div
        className="pointer-events-none absolute -top-24 -right-20 w-80 h-80 rounded-full opacity-35 blur-3xl"
        style={{ background: 'radial-gradient(circle, #A855F7 0%, #7C3AED 40%, transparent 72%)' }}
      />
      <div
        className="pointer-events-none absolute -bottom-28 left-1/4 w-72 h-72 rounded-full opacity-20 blur-3xl"
        style={{ background: 'radial-gradient(circle, #7C3AED 0%, transparent 72%)' }}
      />

      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2 max-w-xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D8B4FE]/80">
            Smart Shuffle
          </p>
          <h2 className={`${compact ? 'text-lg min-[360px]:text-xl' : 'text-xl min-[360px]:text-2xl md:text-3xl'} font-bold text-[#F7F4FF] tracking-tight`}>
            Music flow shaped around your taste
          </h2>
          <p className="text-xs sm:text-sm text-[#A196B5] leading-relaxed">
            Blends favorites, replays, and global or regional discoveries without repeating tracks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => handleLaunch()}
            disabled={smartShuffleLoading}
            className="px-4 min-[360px]:px-6 py-2.5 min-[360px]:py-3 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-white text-xs min-[360px]:text-sm font-semibold leading-none transition inline-flex items-center gap-2 tunify-btn-glow active:scale-[0.98] disabled:opacity-60"
          >
            {smartShuffleLoading ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <Shuffle className="w-4 h-4 shrink-0" />
            )}
            <span>Start Smart Shuffle</span>
          </button>
          <Link
            href="/smart-shuffle"
            className="px-3.5 min-[360px]:px-4 py-2.5 min-[360px]:py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.11] text-[#D8B4FE] text-xs font-medium leading-none inline-flex items-center gap-1.5 transition"
          >
            <span>Studio</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </Link>
        </div>
      </div>

      {/* Mode Selector Chips */}
      <div className="relative z-10 mt-5 flex flex-wrap items-center gap-2">
        {QUICK_MODES.map((m) => (
          <button
            type="button"
            key={m.id}
            onClick={() => setSelectedMode(m.id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium leading-none transition ${
              selectedMode === m.id
                ? 'bg-[#7C3AED] text-white shadow-[0_0_20px_-4px_rgba(168,85,247,0.85)]'
                : 'bg-white/[0.05] text-[#A196B5] hover:text-white hover:bg-white/[0.09]'
            }`}
          >
            {m.label}
          </button>
        ))}

        {selectedMode === 'genre_mix' && (
          <select
            value={selectedGenre}
            onChange={(e) => setSelectedGenre(e.target.value)}
            className="px-3 py-1.5 rounded-full bg-[#090710]/80 text-xs text-[#D8B4FE] focus:outline-none"
          >
            {['Pop', 'Hip-Hop', 'Rap', 'R&B', 'Indie', 'Rock', 'Electronic', 'Jazz', 'Lo-fi', 'K-pop', 'J-pop', 'Afrobeat', 'Latin'].map(
              (g) => (
                <option key={g} value={g} className="bg-[#171020]">
                  {g}
                </option>
              ),
            )}
          </select>
        )}
      </div>
    </section>
  );
}
