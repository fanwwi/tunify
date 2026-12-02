'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  Play,
  Pause,
  Radio,
  Sparkles,
  ShieldCheck,
  ArrowRight,
  Headphones,
  Mic2,
  Disc3,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { usePlayerStore } from '@/store/player-store';
import { useAuthStore } from '@/store/auth-store';
import { PlayerBar } from '@/components/player/PlayerBar';
import { QueueDrawer } from '@/components/player/QueueDrawer';
import { AlbumCard, ArtistCard } from '@/components/music/MediaCards';
import { TunifyWordmark, FrequencyVisualizer } from '@/components/brand/TunifyBrand';
import { formatDuration, getFallbackGradient } from '@/lib/format';
import type { AlbumSummary, ArtistSummary, Genre, Track } from '@/types';

interface LandingData {
  stats: {
    trackCount: number;
    fullStreamCount?: number;
    artistCount: number;
    albumCount: number;
    genreCount: number;
  };
  featuredTracks: Track[];
  featuredAlbums: AlbumSummary[];
  popularArtists?: ArtistSummary[];
  genres: Genre[];
}

export default function LandingPage() {
  const { user } = useAuthStore();
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayerStore();

  const { data } = useQuery({
    queryKey: ['landing-showcase'],
    queryFn: () => apiFetch<LandingData>('/catalog/landing', { skipAuth: true }),
  });

  const featuredTracks = data?.featuredTracks ?? [];

  return (
    <div className="min-h-screen bg-[#090710] text-[#F7F4FF] pb-28 relative overflow-hidden">
      {/* Subtle Ambient Neon Violet Lighting (carefully controlled) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute -top-36 left-1/4 w-[640px] h-[500px] rounded-full opacity-[0.14] blur-[140px]"
          style={{ background: 'radial-gradient(circle, #7C3AED 0%, transparent 70%)' }}
        />
        <div
          className="absolute top-1/2 -right-32 w-[480px] h-[480px] rounded-full opacity-[0.09] blur-[140px]"
          style={{ background: 'radial-gradient(circle, #A855F7 0%, transparent 70%)' }}
        />
      </div>

      {/* Header */}
      <header className="relative z-10 max-w-7xl mx-auto px-5 sm:px-6 h-20 flex items-center justify-between">
        <Link href="/">
          <TunifyWordmark size="md" />
        </Link>

        <nav className="hidden md:flex items-center gap-8 text-sm text-[#A196B5]">
          <Link href="/home" className="hover:text-[#F7F4FF] transition">
            Listen Now
          </Link>
          <Link href="/full-songs" className="hover:text-[#F7F4FF] transition">
            Full Songs
          </Link>
          <Link href="/explore" className="hover:text-[#F7F4FF] transition">
            Explore
          </Link>
          <Link href="/rooms" className="hover:text-[#F7F4FF] transition">
            Listening Rooms
          </Link>
        </nav>

        <div className="flex items-center gap-2.5 sm:gap-3">
          {user ? (
            <Link
              href="/home"
              className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-sm font-semibold transition flex items-center gap-2 shadow-[0_0_24px_-6px_rgba(124,58,237,0.75)]"
            >
              Open Player <ArrowRight className="w-4 h-4" />
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="px-3.5 py-2 text-sm font-medium text-[#F7F4FF] hover:text-[#D8B4FE] transition"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-sm font-semibold transition shadow-[0_0_24px_-6px_rgba(124,58,237,0.75)]"
              >
                Get Started
              </Link>
            </>
          )}
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative z-10 max-w-7xl mx-auto px-5 sm:px-6 pt-12 pb-18 grid lg:grid-cols-12 gap-12 items-center">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="lg:col-span-7 space-y-6"
        >
          <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-[#171020] border border-[#7C3AED]/30 text-xs font-semibold tracking-[0.16em] text-[#D8B4FE] uppercase">
            <FrequencyVisualizer playing bars={4} height={12} />
            FEEL THE FREQUENCY.
          </div>

          <h1 className="text-4xl sm:text-6xl font-bold tracking-tight leading-[1.05] text-[#F7F4FF]">
            Sound engineered
            <br />
            <span className="bg-gradient-to-r from-[#F7F4FF] via-[#D8B4FE] to-[#A855F7] bg-clip-text text-transparent">
              for pure immersion.
            </span>
          </h1>

          <p className="text-base sm:text-lg text-[#A196B5] max-w-xl leading-relaxed font-normal">
            TUNIFY is a modern global music ecosystem uniting full-length authorized streaming,
            synchronized lyrics, official music videos, regional discovery, and real-time social
            listening rooms.
          </p>

          <div className="flex flex-wrap items-center gap-3.5 pt-2">
            <Link
              href="/home"
              className="px-7 py-3.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] font-semibold text-sm transition flex items-center gap-2 shadow-[0_0_28px_-6px_rgba(124,58,237,0.8)]"
            >
              Launch TUNIFY <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/full-songs"
              className="px-6 py-3.5 rounded-full bg-[#171020] hover:bg-[#1E162A] border border-white/10 text-sm font-medium text-[#F7F4FF] transition flex items-center gap-2"
            >
              <Disc3 className="w-4 h-4 text-[#A855F7]" /> Browse Full Songs
            </Link>
          </div>

          {/* Live Database Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-8 border-t border-white/[0.08]">
            {[
              { label: 'Full-Length Songs', value: data?.stats.fullStreamCount ?? '—' },
              { label: 'Catalog Tracks', value: data?.stats.trackCount ?? '—' },
              { label: 'Global Artists', value: data?.stats.artistCount ?? '—' },
              { label: 'Albums & Singles', value: data?.stats.albumCount ?? '—' },
            ].map((stat) => (
              <div key={stat.label}>
                <p className="text-2xl sm:text-3xl font-bold text-[#F7F4FF] tabular-nums">
                  {stat.value}
                </p>
                <p className="text-xs text-[#A196B5] mt-0.5">{stat.label}</p>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Live Playable Editorial Preview Panel */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.08 }}
          className="lg:col-span-5"
        >
          <div className="rounded-3xl bg-[#171020] border border-white/[0.08] p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D8B4FE] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#A855F7]" /> Live Frequency
                </p>
                <h2 className="text-lg font-bold text-[#F7F4FF]">Trending on TUNIFY</h2>
              </div>
              <Link href="/explore" className="text-xs text-[#A196B5] hover:text-[#D8B4FE] transition">
                Explore →
              </Link>
            </div>

            <div className="space-y-2">
              {featuredTracks.slice(0, 6).map((track) => {
                const active = currentTrack?.id === track.id;
                return (
                  <button
                    key={track.id}
                    onClick={() => (active ? togglePlay() : playTrack(track, featuredTracks))}
                    className={`w-full flex items-center gap-3 p-2.5 rounded-xl text-left transition ${
                      active
                        ? 'bg-[#7C3AED]/20 border border-[#A855F7]/35'
                        : 'bg-[#090710]/60 hover:bg-[#1E162A] border border-transparent'
                    }`}
                  >
                    <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0">
                      {track.coverUrl ? (
                        <img src={track.coverUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <div className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(track.id)}`} />
                      )}
                      <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                        {active && isPlaying ? (
                          <Pause className="w-4 h-4 text-[#D8B4FE] fill-current" />
                        ) : (
                          <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                        )}
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-medium truncate ${active ? 'text-[#D8B4FE]' : 'text-[#F7F4FF]'}`}>
                        {track.title}
                      </p>
                      <p className="text-xs text-[#A196B5] truncate">{track.artist.name}</p>
                    </div>
                    {active && isPlaying ? (
                      <FrequencyVisualizer playing bars={4} height={14} />
                    ) : (
                      <span className="text-xs text-[#A196B5] tabular-nums">
                        {formatDuration(track.duration)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </motion.div>
      </section>

      {/* Core Pillars */}
      <section className="relative z-10 max-w-7xl mx-auto px-5 sm:px-6 py-10">
        <div className="grid md:grid-cols-3 gap-5">
          {[
            {
              icon: Headphones,
              title: 'Uninterrupted Studio Audio',
              desc: 'Persistent global audio engine with HTTP Range streaming, Media Session lock-screen controls, and installable PWA mode.',
            },
            {
              icon: Mic2,
              title: 'Synchronized Lyrics & Video',
              desc: 'Live LRC & word-level lyrics sync, click-to-seek reading mode, official music videos, and multi-language WebVTT subtitles.',
            },
            {
              icon: Radio,
              title: 'Social Listening & Taste DNA',
              desc: 'Server-authoritative listening rooms over Socket.IO, personalized Song & Artist Radio, and real listening analytics.',
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="rounded-2xl bg-[#171020] border border-white/[0.06] p-6"
              >
                <div className="w-10 h-10 rounded-xl bg-[#7C3AED]/20 text-[#D8B4FE] flex items-center justify-center mb-4">
                  <Icon className="w-5 h-5 text-[#A855F7]" />
                </div>
                <h3 className="text-base font-semibold text-[#F7F4FF] mb-2">{feat.title}</h3>
                <p className="text-sm text-[#A196B5] leading-relaxed">{feat.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Popular Artists */}
      {data?.popularArtists?.length ? (
        <section className="relative z-10 max-w-7xl mx-auto px-5 sm:px-6 py-10">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-2xl font-bold text-[#F7F4FF]">Global Artists</h2>
            <Link href="/explore" className="text-sm text-[#D8B4FE] hover:underline">
              Discover all →
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3.5">
            {data.popularArtists.slice(0, 8).map((artist) => (
              <ArtistCard key={artist.id} artist={artist} />
            ))}
          </div>
        </section>
      ) : null}

      {/* Featured Albums */}
      {data?.featuredAlbums?.length ? (
        <section className="relative z-10 max-w-7xl mx-auto px-5 sm:px-6 py-10">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-2xl font-bold text-[#F7F4FF]">Featured Releases</h2>
            <Link href="/explore" className="text-sm text-[#D8B4FE] hover:underline">
              Browse catalog →
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {data.featuredAlbums.map((album) => (
              <AlbumCard key={album.id} album={album} />
            ))}
          </div>
        </section>
      ) : null}

      {/* Footer Notice */}
      <section className="relative z-10 max-w-7xl mx-auto px-5 sm:px-6 pt-6 pb-8">
        <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#A196B5]">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-[#A855F7] shrink-0" />
            <span>
              TUNIFY transparently distinguishes verified Full-Length Tracks, Authorized 30s
              Previews, and Official Embedded Music Videos with complete source attribution.
            </span>
          </div>
          <Link
            href="/register"
            className="px-4 py-2 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] font-semibold shrink-0 transition"
          >
            Create Account
          </Link>
        </div>
      </section>

      <QueueDrawer />
      <PlayerBar />
    </div>
  );
}
