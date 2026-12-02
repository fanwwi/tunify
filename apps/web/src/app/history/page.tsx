'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  BarChart,
  Bar,
} from 'recharts';
import { BarChart3, Clock, Flame, Disc3, Trash2, Sparkles } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { TrackRow } from '@/components/music/TrackRow';
import { ArtistCard } from '@/components/music/MediaCards';
import { useToast } from '@/components/providers/ToastProvider';
import { formatRelativeDate } from '@/lib/format';
import type { ArtistSummary, Track } from '@/types';

interface AnalyticsData {
  summary: {
    totalPlays: number;
    completedPlays: number;
    totalListeningSeconds: number;
    totalListeningMinutes: number;
    totalListeningHours: number;
    uniqueArtists: number;
    uniqueTracks: number;
  };
  topArtists: Array<{ artist: ArtistSummary; plays: number; totalSeconds: number }>;
  topTracks: Array<{ track: Track; plays: number; totalSeconds: number }>;
  favoriteGenres: Array<{ id: string; name: string; color: string; plays: number; percentage: number }>;
  dailyActivity: Array<{ date: string; plays: number; minutes: number }>;
  monthlyStats: Array<{ month: string; plays: number; minutes: number }>;
  tasteProfile: {
    energy: number;
    valence: number;
    acousticness: number;
    averageBpm: number;
    diversityScore: number;
    peakListeningHour: number;
    vibeLabel: string;
  };
}

interface RecentResponse {
  history: Array<{
    id: string;
    playedAt: string;
    durationPlayed: number;
    completed: boolean;
    track: Track;
  }>;
}

export default function HistoryAndStatsPage() {
  const { user } = useAuthStore();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: stats, isLoading } = useQuery({
    queryKey: ['analytics-me', user?.id],
    queryFn: () => apiFetch<AnalyticsData>('/analytics/me'),
    enabled: Boolean(user),
  });

  const { data: recent } = useQuery({
    queryKey: ['playback-recent', user?.id],
    queryFn: () => apiFetch<RecentResponse>('/playback/recent?limit=40'),
    enabled: Boolean(user),
  });

  const handleClearHistory = async () => {
    if (!confirm('Clear your entire listening history?')) return;
    await apiFetch('/playback/history', { method: 'DELETE' });
    queryClient.invalidateQueries({ queryKey: ['analytics-me'] });
    queryClient.invalidateQueries({ queryKey: ['playback-recent'] });
    toast('Listening history cleared', 'info');
  };

  return (
    <AppShell>
      {!user ? (
        <div className="rounded-3xl bg-[#171020] border border-white/[0.08] p-12 text-center max-w-lg mx-auto mt-12">
          <BarChart3 className="w-10 h-10 text-[#A855F7] mx-auto mb-3" />
          <h1 className="text-2xl font-bold text-[#F7F4FF]">Listening History & Analytics</h1>
          <p className="text-sm text-[#A196B5] mt-2 mb-6">
            Sign in to explore your personal music statistics, taste DNA, and play history.
          </p>
          <Link
            href="/login"
            className="px-6 py-3 rounded-full bg-[#7C3AED] text-[#F7F4FF] text-sm font-semibold"
          >
            Sign In
          </Link>
        </div>
      ) : isLoading ? (
        <div className="py-20 text-center text-sm text-[#A196B5]">Calculating your listening analytics...</div>
      ) : (
        <div className="space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#A855F7] flex items-center gap-1.5 mb-1">
                <Sparkles className="w-3.5 h-3.5" /> PostgreSQL Live Telemetry
              </p>
              <h1 className="text-3xl font-bold text-[#F7F4FF]">Listening History & Statistics</h1>
            </div>
            <button
              onClick={handleClearHistory}
              className="px-4 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 text-xs font-medium flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear History
            </button>
          </div>

          {stats && (
            <>
              {/* Top Metric Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  {
                    label: 'Total Listening Time',
                    value: `${stats.summary.totalListeningMinutes} min`,
                    sub: `${stats.summary.totalListeningHours} hours total`,
                    icon: Clock,
                  },
                  {
                    label: 'Total Plays',
                    value: stats.summary.totalPlays,
                    sub: `${stats.summary.completedPlays} completed streams`,
                    icon: Flame,
                  },
                  {
                    label: 'Unique Artists',
                    value: stats.summary.uniqueArtists,
                    sub: `${stats.summary.uniqueTracks} unique tracks`,
                    icon: Disc3,
                  },
                  {
                    label: 'Music Taste Persona',
                    value: stats.tasteProfile.vibeLabel,
                    sub: `Avg ${stats.tasteProfile.averageBpm} BPM • Peak ${stats.tasteProfile.peakListeningHour}:00`,
                    icon: Sparkles,
                  },
                ].map((card) => {
                  const Icon = card.icon;
                  return (
                    <div
                      key={card.label}
                      className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5"
                    >
                      <div className="flex items-center justify-between text-[#A196B5] mb-2">
                        <span className="text-xs">{card.label}</span>
                        <Icon className="w-4 h-4 text-[#A855F7]" />
                      </div>
                      <p className="text-xl md:text-2xl font-bold text-[#F7F4FF] truncate">
                        {card.value}
                      </p>
                      <p className="text-xs text-[#A196B5] mt-1">{card.sub}</p>
                    </div>
                  );
                })}
              </div>

              {/* Charts Row */}
              <div className="grid lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 rounded-2xl bg-[#171020] border border-white/[0.06] p-5">
                  <h2 className="text-base font-bold text-[#F7F4FF] mb-4">
                    14-Day Listening Activity (Plays)
                  </h2>
                  <div className="h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={stats.dailyActivity}>
                        <defs>
                          <linearGradient id="sonoraViolet" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#A855F7" stopOpacity={0.5} />
                            <stop offset="95%" stopColor="#A855F7" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <XAxis
                          dataKey="date"
                          stroke="#A196B5"
                          fontSize={11}
                          tickFormatter={(v: string) => v.slice(5)}
                        />
                        <YAxis stroke="#A196B5" fontSize={11} allowDecimals={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#1E162A',
                            border: '1px solid rgba(255,255,255,0.1)',
                            borderRadius: '12px',
                            fontSize: '12px',
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="plays"
                          stroke="#A855F7"
                          strokeWidth={2}
                          fill="url(#sonoraViolet)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Personal Taste DNA */}
                <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5 flex flex-col justify-between">
                  <div>
                    <h2 className="text-base font-bold text-[#F7F4FF] mb-4">Sonic Taste Profile</h2>
                    <div className="space-y-4">
                      {[
                        { label: 'Energy', pct: Math.round(stats.tasteProfile.energy * 100) },
                        { label: 'Mood / Valence', pct: Math.round(stats.tasteProfile.valence * 100) },
                        {
                          label: 'Acousticness',
                          pct: Math.round(stats.tasteProfile.acousticness * 100),
                        },
                        { label: 'Artist Diversity', pct: stats.tasteProfile.diversityScore },
                      ].map((m) => (
                        <div key={m.label}>
                          <div className="flex justify-between text-xs mb-1">
                            <span className="text-[#A196B5]">{m.label}</span>
                            <span className="text-[#F7F4FF] font-semibold">{m.pct}%</span>
                          </div>
                          <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] to-[#A855F7]"
                              style={{ width: `${m.pct}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Favorite Genres & Monthly Stats */}
              <div className="grid lg:grid-cols-2 gap-6">
                <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5">
                  <h2 className="text-base font-bold text-[#F7F4FF] mb-4">Favorite Genres</h2>
                  <div className="space-y-3">
                    {stats.favoriteGenres.map((g) => (
                      <div key={g.id}>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-[#F7F4FF] font-medium">{g.name}</span>
                          <span className="text-[#A196B5]">
                            {g.plays} plays ({g.percentage}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${g.percentage}%`, backgroundColor: g.color }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5">
                  <h2 className="text-base font-bold text-[#F7F4FF] mb-4">Monthly Listening (Minutes)</h2>
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={stats.monthlyStats}>
                        <XAxis dataKey="month" stroke="#A196B5" fontSize={11} />
                        <YAxis stroke="#A196B5" fontSize={11} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#1E162A',
                            border: '1px solid rgba(255,255,255,0.1)',
                            borderRadius: '12px',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="minutes" fill="#A855F7" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Top Artists */}
              {stats.topArtists.length > 0 && (
                <section>
                  <h2 className="text-xl font-bold text-[#F7F4FF] mb-4">Most Listened Artists</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                    {stats.topArtists.slice(0, 5).map((item) => (
                      <ArtistCard key={item.artist.id} artist={item.artist} />
                    ))}
                  </div>
                </section>
              )}

              {/* Top Tracks */}
              {stats.topTracks.length > 0 && (
                <section>
                  <h2 className="text-xl font-bold text-[#F7F4FF] mb-4">Most Played Tracks</h2>
                  <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-2">
                    {stats.topTracks.map((item, idx) => (
                      <TrackRow
                        key={item.track.id}
                        track={item.track}
                        index={idx}
                        queue={stats.topTracks.map((t) => t.track)}
                      />
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {/* Chronological History */}
          <section>
            <h2 className="text-xl font-bold text-[#F7F4FF] mb-4">Recent Listening Log</h2>
            <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-2">
              {!recent?.history?.length ? (
                <p className="p-8 text-center text-sm text-[#A196B5]">No recent plays recorded.</p>
              ) : (
                recent.history.map((h, idx) => (
                  <div key={h.id} className="flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <TrackRow
                        track={h.track}
                        index={idx}
                        queue={recent.history.map((x) => x.track)}
                        showPlays={false}
                      />
                    </div>
                    <span className="hidden lg:inline text-[11px] text-[#A196B5] pr-3 whitespace-nowrap">
                      {formatRelativeDate(h.playedAt)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
