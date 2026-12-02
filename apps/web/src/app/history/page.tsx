'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Trash2,
  Sparkles,
  Globe2,
  Languages,
  UserCheck,
  Music2,
  ShieldCheck,
} from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip } from 'recharts';
import { AppShell } from '@/components/layout/AppShell';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { SongRow } from '@/components/music/SongRow';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api';
import type { TasteProfileData, YouTubeSong } from '@/types';

export default function TasteAndHistoryPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  const { data: taste } = useQuery({
    queryKey: ['taste-profile'],
    queryFn: () => apiFetch<TasteProfileData>('/taste/profile'),
  });

  const { data: recent } = useQuery({
    queryKey: ['playback-recent-full'],
    queryFn: () => apiFetch<{ uniqueSongs: YouTubeSong[] }>('/playback/recent?limit=30'),
  });

  const handleReset = async () => {
    setResetting(true);
    try {
      await apiFetch('/taste/reset', { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['taste-profile'] });
      queryClient.invalidateQueries({ queryKey: ['playback-recent-full'] });
      queryClient.invalidateQueries({ queryKey: ['playback-recent'] });
      toast('History and Taste Profile reset cleanly', 'success');
      setConfirmReset(false);
    } catch {
      toast('Failed to reset personal data', 'error');
    } finally {
      setResetting(false);
    }
  };

  return (
    <AppShell>
      <RequireAuth>
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A855F7] uppercase tracking-widest">
                <BarChart3 className="w-3.5 h-3.5" /> Personal Taste Profile
              </span>
              <h1 className="text-2xl sm:text-3xl font-black text-[#F7F4FF] mt-1">
                Music Taste &amp; Listening Trends
              </h1>
              <p className="text-xs text-[#A196B5] mt-1 inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#A855F7]" />
                {taste?.dataNotice ||
                  'Calculated strictly from your TUNIFY interactions — never YouTube views.'}
              </p>
            </div>

            {!confirmReset ? (
              <button
                onClick={() => setConfirmReset(true)}
                className="px-4 py-2 rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-300 inline-flex items-center gap-1.5 transition shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" /> Reset History &amp; Taste Data
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  onClick={handleReset}
                  disabled={resetting}
                  className="px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white"
                >
                  {resetting ? 'Clearing...' : 'Confirm Clear All'}
                </button>
                <button
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-2 rounded-full bg-white/10 text-xs text-[#F7F4FF]"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          {/* Summary KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { label: 'TUNIFY Plays', value: taste?.summary.totalPlays ?? 0 },
              { label: 'Replays', value: taste?.summary.totalReplays ?? 0 },
              { label: 'Unique Artists', value: taste?.summary.uniqueArtists ?? 0 },
              { label: 'Completion Rate', value: `${taste?.summary.completionRate ?? 100}%` },
              { label: 'Listening Time', value: `${taste?.summary.totalListeningMinutes ?? 0}m` },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl bg-[#171020] border border-white/[0.07] p-4"
              >
                <p className="text-[11px] text-[#A196B5]">{stat.label}</p>
                <p className="text-2xl font-black text-[#F7F4FF] mt-1">{stat.value}</p>
              </div>
            ))}
          </div>

          {/* Listening Trends Chart */}
          <div className="rounded-3xl bg-[#171020] border border-white/[0.07] p-5">
            <h2 className="text-sm font-bold text-[#F7F4FF] mb-4">
              14-Day Listening Trends (TUNIFY Activity)
            </h2>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={taste?.listeningTrends.daily || []}>
                  <defs>
                    <linearGradient id="tunifyNeon" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#A855F7" stopOpacity={0.6} />
                      <stop offset="95%" stopColor="#7C3AED" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="date" stroke="#A196B5" fontSize={10} tickFormatter={(d) => String(d).slice(5)} />
                  <YAxis stroke="#A196B5" fontSize={10} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      background: '#171020',
                      border: '1px solid rgba(168,85,247,0.4)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="plays"
                    stroke="#A855F7"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#tunifyNeon)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Top Genres, Countries & Languages */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-[#171020] border border-white/[0.07] p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#F7F4FF] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#A855F7]" /> Top Genres
              </h2>
              {taste?.topGenres?.length ? (
                <div className="space-y-2.5">
                  {taste.topGenres.slice(0, 6).map((g) => (
                    <div key={g.code}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-[#F7F4FF]">{g.name}</span>
                        <span className="text-[#D8B4FE]">{g.percentage}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#7C3AED] to-[#A855F7]"
                          style={{ width: `${Math.max(6, g.percentage)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#A196B5]">Play or favorite songs to map your top genres.</p>
              )}
            </div>

            <div className="rounded-2xl bg-[#171020] border border-white/[0.07] p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#F7F4FF] flex items-center gap-2">
                <Globe2 className="w-4 h-4 text-[#A855F7]" /> Favorite Countries
              </h2>
              {taste?.favoriteCountries?.length ? (
                <div className="space-y-2">
                  {taste.favoriteCountries.slice(0, 6).map((c) => (
                    <div key={c.code} className="flex items-center justify-between text-xs py-1">
                      <span className="text-[#F7F4FF]">{c.name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-[#7C3AED]/20 text-[#D8B4FE] text-[10px]">
                        {c.percentage}%
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#A196B5]">Explore regional scenes to see your top countries.</p>
              )}
            </div>

            <div className="rounded-2xl bg-[#171020] border border-white/[0.07] p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#F7F4FF] flex items-center gap-2">
                <Languages className="w-4 h-4 text-[#A855F7]" /> Favorite Languages
              </h2>
              {taste?.favoriteLanguages?.length ? (
                <div className="space-y-2">
                  {taste.favoriteLanguages.slice(0, 6).map((l) => (
                    <div key={l.code} className="flex items-center justify-between text-xs py-1">
                      <span className="text-[#F7F4FF]">{l.name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-[#7C3AED]/20 text-[#D8B4FE] text-[10px]">
                        {l.percentage}%
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#A196B5]">Your preferred music languages will appear here.</p>
              )}
            </div>
          </div>

          {/* Favorite Artists & Recently Discovered Artists */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-[#171020] border border-white/[0.07] p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#F7F4FF] flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#A855F7]" /> Favorite Artists
              </h2>
              {taste?.favoriteArtists?.length ? (
                <div className="space-y-2">
                  {taste.favoriteArtists.slice(0, 8).map((a) => (
                    <div
                      key={a.name}
                      className="flex items-center justify-between text-xs py-1.5 border-b border-white/[0.05] last:border-0"
                    >
                      {a.channelId ? (
                        <Link
                          href={`/channel/${a.channelId}?name=${encodeURIComponent(a.name)}`}
                          className="font-semibold text-[#F7F4FF] hover:text-[#D8B4FE]"
                        >
                          {a.name}
                        </Link>
                      ) : (
                        <span className="font-semibold text-[#F7F4FF]">{a.name}</span>
                      )}
                      <span className="text-[#A196B5]">
                        {a.plays} plays • {a.likes} likes
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#A196B5]">No artist taste data recorded yet.</p>
              )}
            </div>

            <div className="rounded-2xl bg-[#171020] border border-white/[0.07] p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#F7F4FF] flex items-center gap-2">
                <Music2 className="w-4 h-4 text-[#A855F7]" /> Recently Discovered Artists
              </h2>
              {taste?.recentlyDiscoveredArtists?.length ? (
                <div className="space-y-2">
                  {taste.recentlyDiscoveredArtists.map((a) => (
                    <div
                      key={a.name}
                      className="flex items-center justify-between text-xs py-1.5 border-b border-white/[0.05] last:border-0"
                    >
                      <span className="font-semibold text-[#F7F4FF]">{a.name}</span>
                      <span className="text-[11px] text-[#A196B5]">
                        Discovered {new Date(a.discoveredAt).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#A196B5]">Start listening to track newly discovered artists.</p>
              )}
            </div>
          </div>

          {/* Most Played Songs & Recently Played */}
          <div className="rounded-3xl bg-[#171020] border border-white/[0.07] p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#F7F4FF]">Recently Played</h2>
            {recent?.uniqueSongs?.length ? (
              <div className="space-y-1">
                {recent.uniqueSongs.map((song, idx) => (
                  <SongRow
                    key={`${song.videoId}-${idx}`}
                    song={song}
                    index={idx}
                    queue={recent.uniqueSongs}
                    contextType="recent"
                  />
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#A196B5] py-6 text-center">No listening history yet.</p>
            )}
          </div>
        </div>
      </RequireAuth>
    </AppShell>
  );
}
