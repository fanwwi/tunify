'use client';

import React from 'react';
import Link from 'next/link';
import { Sparkles, Globe2, Compass, Flame, ArrowRight, Play, ShieldCheck } from 'lucide-react';
import { TunifyWordmark } from '@/components/brand/TunifyBrand';
import { useAuthStore } from '@/store/auth-store';

export default function LandingPage() {
  const { user } = useAuthStore();

  return (
    <div className="min-h-screen bg-[#090710] text-[#F7F4FF] relative overflow-hidden">
      {/* Ambient Neon Violet Glow */}
      <div
        className="pointer-events-none fixed top-[-120px] left-1/2 -translate-x-1/2 w-[780px] h-[440px] rounded-full opacity-20 blur-[140px]"
        style={{ background: 'radial-gradient(circle, #7C3AED 0%, #A855F7 40%, transparent 72%)' }}
      />

      <header className="relative z-10 max-w-6xl mx-auto px-5 py-6 flex items-center justify-between">
        <TunifyWordmark size="md" showSlogan />
        <div className="flex items-center gap-3">
          {user ? (
            <Link
              href="/home"
              className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-xs font-semibold text-white transition shadow-[0_0_24px_-4px_rgba(168,85,247,0.8)]"
            >
              Open TUNIFY
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="px-4 py-2 rounded-full text-xs font-medium text-[#D8B4FE] hover:text-white transition"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-xs font-semibold text-white transition shadow-[0_0_24px_-4px_rgba(168,85,247,0.8)]"
              >
                Get Started
              </Link>
            </>
          )}
        </div>
      </header>

      <main className="relative z-10 max-w-6xl mx-auto px-5 pt-14 pb-24 space-y-20">
        <section className="text-center max-w-3xl mx-auto space-y-6">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#171020] border border-[#7C3AED]/40 text-xs font-semibold text-[#D8B4FE]">
            <Sparkles className="w-3.5 h-3.5 text-[#A855F7]" /> TUNIFY 5.0 • Global Discovery &amp; Smart Shuffle
          </div>
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-black tracking-tight leading-[1.08]">
            Discover Global &amp; Central Asian Music{' '}
            <span className="bg-gradient-to-r from-[#A855F7] via-[#D8B4FE] to-[#7C3AED] bg-clip-text text-transparent">
              Shaped By Your Taste
            </span>
          </h1>
          <p className="text-sm sm:text-base text-[#A196B5] max-w-2xl mx-auto leading-relaxed">
            Explore Global Hits, Kyrgyz Pop &amp; Traditional, Kazakh Indie &amp; Q-Pop, Central
            Asian scenes, and personalized Smart Shuffle mixes — powered by YouTube Data API v3 and
            the official YouTube IFrame Player.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/home"
              className="px-7 py-3.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-white text-sm font-bold transition inline-flex items-center gap-2 shadow-[0_0_32px_-4px_rgba(168,85,247,0.85)]"
            >
              <Play className="w-4 h-4 fill-current" /> Start Discovering
            </Link>
            <Link
              href="/smart-shuffle"
              className="px-6 py-3.5 rounded-full bg-[#171020] hover:bg-white/10 border border-white/10 text-[#D8B4FE] text-sm font-semibold inline-flex items-center gap-2 transition"
            >
              <Sparkles className="w-4 h-4 text-[#A855F7]" /> Try Smart Shuffle{' '}
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              icon: Sparkles,
              title: 'Intelligent Smart Shuffle',
              desc: '8 taste-aware modes (My Taste, Discover, Kyrgyz Mix, Kazakh Mix, Regional Mix, Global Hits, Genre Mix, Favorites Mix) that learn from your favorites, replays, and skips.',
            },
            {
              icon: Globe2,
              title: 'Global & Central Asian Depth',
              desc: '48+ curated discovery categories spanning Global Music, Kyrgyz Music, Kazakh Music, Uzbekistan, Tajikistan, Turkey, Russia, USA, UK, Korea, Japan & more.',
            },
            {
              icon: Flame,
              title: 'Official YouTube Compliance',
              desc: 'Built cleanly around the visible official YouTube IFrame Player with transparent attribution, quota protection, Taste Profile analytics, and authorized LRC lyrics.',
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="rounded-3xl bg-[#171020] border border-white/[0.07] p-6 space-y-3"
              >
                <div className="w-11 h-11 rounded-2xl bg-[#7C3AED]/20 border border-[#7C3AED]/35 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-[#A855F7]" />
                </div>
                <h3 className="text-base font-bold text-[#F7F4FF]">{feat.title}</h3>
                <p className="text-xs text-[#A196B5] leading-relaxed">{feat.desc}</p>
              </div>
            );
          })}
        </section>

        <section className="rounded-3xl bg-[#171020] border border-white/[0.07] p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-6 h-6 text-[#A855F7] shrink-0" />
            <div>
              <p className="text-sm font-bold text-[#F7F4FF]">
                Ready to explore 48+ Global, Kyrgyz &amp; Kazakh Music Categories?
              </p>
              <p className="text-xs text-[#A196B5]">
                Save Favorite Songs, build collaborative playlists, and track your personal Taste
                Profile.
              </p>
            </div>
          </div>
          <Link
            href="/explore"
            className="px-5 py-2.5 rounded-full bg-white/[0.08] hover:bg-[#7C3AED] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition shrink-0"
          >
            <Compass className="w-4 h-4" /> Explore Regions
          </Link>
        </section>
      </main>
    </div>
  );
}
