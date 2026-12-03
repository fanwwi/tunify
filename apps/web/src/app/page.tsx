'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Play } from 'lucide-react';
import { TunifyWordmark } from '@/components/brand/TunifyBrand';
import { getDefaultRouteForRole } from '@/lib/auth-routing';
import { useAuthStore } from '@/store/auth-store';

export default function LandingPage() {
  const { user } = useAuthStore();

  return (
    <div className="min-h-screen bg-[#090710] text-[#F7F4FF] relative overflow-hidden flex flex-col">
      {/* Soft Neon Violet Ambient Glow */}
      <div
        className="pointer-events-none fixed -top-36 left-1/2 -translate-x-1/2 w-[820px] h-[460px] rounded-full opacity-25 blur-[150px]"
        style={{ background: 'radial-gradient(circle, #7C3AED 0%, #A855F7 42%, transparent 72%)' }}
      />
      <div
        className="pointer-events-none fixed bottom-[-180px] right-[-120px] w-[520px] h-[420px] rounded-full opacity-15 blur-[140px]"
        style={{ background: 'radial-gradient(circle, #A855F7 0%, transparent 70%)' }}
      />

      <header className="relative z-10 max-w-5xl w-full mx-auto px-3 min-[360px]:px-6 py-4 sm:py-7 flex items-center justify-between gap-2">
        <TunifyWordmark size="responsive" />
        <div className="flex items-center gap-1 min-[360px]:gap-2 sm:gap-3 shrink-0">
          {user ? (
            <Link
              href={getDefaultRouteForRole(user.role)}
              className="px-3 min-[360px]:px-4 sm:px-5 py-2 sm:py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[11px] min-[360px]:text-xs font-semibold leading-none text-white transition tunify-btn-glow inline-flex items-center whitespace-nowrap"
            >
              {user.role === 'ADMIN' ? 'Open Admin' : 'Open TUNIFY'}
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="px-2 min-[360px]:px-3 sm:px-4 py-2 rounded-full text-[11px] min-[360px]:text-xs font-medium leading-none text-[#D8B4FE] hover:text-white transition inline-flex items-center whitespace-nowrap"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className="px-2.5 min-[360px]:px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[11px] min-[360px]:text-xs font-semibold leading-none text-white transition tunify-btn-glow inline-flex items-center whitespace-nowrap"
              >
                Get Started
              </Link>
            </>
          )}
        </div>
      </header>

      <main className="relative z-10 max-w-5xl w-full mx-auto px-3 min-[360px]:px-6 flex-1 flex flex-col justify-center py-8 sm:py-16 space-y-12 sm:space-y-20">
        <section className="text-center max-w-3xl mx-auto space-y-4 sm:space-y-6">
          <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.22em] text-[#D8B4FE]/75">
            Global Music Discovery
          </p>
          <h1 className="text-[28px] min-[360px]:text-4xl sm:text-5xl md:text-6xl font-bold tracking-tight leading-[1.12] break-words">
            Music shaped by{' '}
            <span className="bg-gradient-to-r from-[#A855F7] via-[#D8B4FE] to-[#7C3AED] bg-clip-text text-transparent">
              your frequency
            </span>
          </h1>
          <p className="text-xs min-[360px]:text-sm sm:text-base text-[#A196B5] max-w-xl mx-auto leading-relaxed">
            Global hits, Kyrgyz and Kazakh scenes, and taste-aware Smart Shuffle in one calm,
            focused player.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pt-2">
            <Link
              href="/home"
              className="px-5 min-[360px]:px-7 py-3 sm:py-3.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-white text-xs min-[360px]:text-sm font-semibold leading-none transition inline-flex items-center gap-2 tunify-btn-glow"
            >
              <Play className="w-4 h-4 fill-current shrink-0" />
              <span>Start Listening</span>
            </Link>
            <Link
              href="/smart-shuffle"
              className="px-4 min-[360px]:px-6 py-3 sm:py-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] text-[#D8B4FE] text-xs min-[360px]:text-sm font-medium leading-none inline-flex items-center gap-2 transition"
            >
              <span>Smart Shuffle</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </Link>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
          {[
            {
              title: 'Smart Shuffle',
              desc: 'Eight taste-aware modes that adapt to your favorites, replays, and skips without endless repeats.',
            },
            {
              title: 'Global & Regional Depth',
              desc: 'Curated worlds across Kyrgyz, Kazakh, Central Asian, and international music scenes.',
            },
            {
              title: 'Personal Space',
              desc: 'Saved favorites, collaborative playlists, and personal listening trends.',
            },
          ].map((feat) => (
            <div
              key={feat.title}
              className="rounded-3xl bg-white/[0.025] p-5 sm:p-6 space-y-2 tunify-glow-soft"
            >
              <h3 className="text-base font-semibold text-[#F7F4FF]">{feat.title}</h3>
              <p className="text-xs text-[#A196B5] leading-relaxed">{feat.desc}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
