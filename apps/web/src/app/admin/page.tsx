'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, Activity, Users, Mic2, RefreshCw, Check, X } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { useAuthStore } from '@/store/auth-store';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api';

export default function AdminDashboardPage() {
  const { user } = useAuthStore();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [clearing, setClearing] = useState(false);

  const { data: analytics } = useQuery({
    queryKey: ['admin-analytics'],
    queryFn: () =>
      apiFetch<{
        totals: {
          users: number;
          playlists: number;
          favoriteSongs: number;
          favoriteArtists: number;
          listeningEvents: number;
          publishedLyrics: number;
          pendingLyrics: number;
          openReports: number;
        };
        youtubeQuota: {
          configured: boolean;
          dateKey: string;
          unitsUsed: number;
          dailyLimit: number;
          softLimit: number;
          remainingUnits: number;
          requestsToday: number;
          cacheHitsToday: number;
          deduplicatedToday: number;
        };
        infrastructure: { redisConnected: boolean };
      }>('/admin/analytics'),
    enabled: user?.role === 'ADMIN',
  });

  const { data: usersData } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          email: string;
          role: string;
          isActive: boolean;
          profile?: { username: string; displayName: string } | null;
          _count: { playlists: number; favoriteSongs: number; recentlyPlayed: number };
        }>;
      }>('/admin/users'),
    enabled: user?.role === 'ADMIN',
  });

  const { data: lyricsQueue } = useQuery({
    queryKey: ['admin-lyrics-queue'],
    queryFn: () =>
      apiFetch<
        Array<{
          id: string;
          videoId: string;
          titleHint?: string | null;
          artistHint?: string | null;
          language: string;
          label: string;
          status: string;
          attribution: string;
        }>
      >('/lyrics/admin/queue'),
    enabled: user?.role === 'ADMIN',
  });

  const handleClearCache = async () => {
    setClearing(true);
    try {
      await apiFetch('/admin/cache/clear', { method: 'POST' });
      toast('Transient YouTube discovery cache cleared', 'success');
      queryClient.invalidateQueries({ queryKey: ['admin-analytics'] });
    } catch {
      toast('Failed to clear cache', 'error');
    } finally {
      setClearing(false);
    }
  };

  const handleReviewLyrics = async (id: string, decision: 'APPROVE' | 'REJECT') => {
    await apiFetch(`/lyrics/admin/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    queryClient.invalidateQueries({ queryKey: ['admin-lyrics-queue'] });
    toast(`Lyrics ${decision.toLowerCase()}d`, 'success');
  };

  return (
    <AppShell>
      <RequireAuth>
        {user?.role !== 'ADMIN' ? (
          <div className="p-12 text-center text-sm text-[#A196B5]">
            Administrator access required.
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 uppercase tracking-widest">
                  <ShieldCheck className="w-4 h-4" /> TUNIFY 5.0 Administration
                </span>
                <h1 className="text-2xl sm:text-3xl font-black text-[#F7F4FF] mt-1">
                  Platform &amp; YouTube Quota Monitor
                </h1>
              </div>
              <button
                onClick={handleClearCache}
                disabled={clearing}
                className="px-4 py-2 rounded-full bg-[#171020] hover:bg-[#7C3AED] border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${clearing ? 'animate-spin' : ''}`} /> Clear
                Transient Cache
              </button>
            </div>

            {/* YouTube API Quota Card */}
            {analytics?.youtubeQuota && (
              <div className="rounded-3xl bg-[#171020] border border-[#7C3AED]/35 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#F7F4FF] flex items-center gap-2">
                    <Activity className="w-4 h-4 text-[#A855F7]" /> YouTube Data API v3 Quota (
                    {analytics.youtubeQuota.dateKey})
                  </h2>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold ${
                      analytics.youtubeQuota.configured
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {analytics.youtubeQuota.configured ? 'API Key Configured' : 'API Key Not Set'}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  <div className="rounded-xl bg-[#090710] p-3">
                    <p className="text-[#A196B5]">Units Used</p>
                    <p className="text-lg font-bold text-[#F7F4FF]">
                      {analytics.youtubeQuota.unitsUsed} / {analytics.youtubeQuota.dailyLimit}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#090710] p-3">
                    <p className="text-[#A196B5]">Remaining</p>
                    <p className="text-lg font-bold text-[#D8B4FE]">
                      {analytics.youtubeQuota.remainingUnits}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#090710] p-3">
                    <p className="text-[#A196B5]">API Requests</p>
                    <p className="text-lg font-bold text-[#F7F4FF]">
                      {analytics.youtubeQuota.requestsToday}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#090710] p-3">
                    <p className="text-[#A196B5]">Cache Hits</p>
                    <p className="text-lg font-bold text-emerald-300">
                      {analytics.youtubeQuota.cacheHitsToday}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#090710] p-3">
                    <p className="text-[#A196B5]">Deduplicated</p>
                    <p className="text-lg font-bold text-[#A855F7]">
                      {analytics.youtubeQuota.deduplicatedToday}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Platform Totals */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Users', value: analytics?.totals.users ?? 0 },
                { label: 'Playlists', value: analytics?.totals.playlists ?? 0 },
                { label: 'Saved Favorite Songs', value: analytics?.totals.favoriteSongs ?? 0 },
                { label: 'TUNIFY Listening Events', value: analytics?.totals.listeningEvents ?? 0 },
              ].map((k) => (
                <div key={k.label} className="rounded-2xl bg-[#171020] border border-white/[0.07] p-4">
                  <p className="text-xs text-[#A196B5]">{k.label}</p>
                  <p className="text-2xl font-black text-[#F7F4FF] mt-1">{k.value}</p>
                </div>
              ))}
            </div>

            {/* Users Table */}
            <div className="rounded-3xl bg-[#171020] border border-white/[0.07] p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#F7F4FF] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#A855F7]" /> Users ({usersData?.items?.length || 0})
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-[#A196B5] border-b border-white/[0.07]">
                    <tr>
                      <th className="py-2 pr-4">User</th>
                      <th className="py-2 pr-4">Role</th>
                      <th className="py-2 pr-4">Playlists</th>
                      <th className="py-2 pr-4">Favorites</th>
                      <th className="py-2">Plays</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(usersData?.items || []).map((u) => (
                      <tr key={u.id} className="border-b border-white/[0.04]">
                        <td className="py-2.5 pr-4">
                          <p className="font-semibold text-[#F7F4FF]">
                            {u.profile?.displayName || u.email}
                          </p>
                          <p className="text-[11px] text-[#A196B5]">{u.email}</p>
                        </td>
                        <td className="py-2.5 pr-4 text-[#D8B4FE]">{u.role}</td>
                        <td className="py-2.5 pr-4">{u._count.playlists}</td>
                        <td className="py-2.5 pr-4">{u._count.favoriteSongs}</td>
                        <td className="py-2.5">{u._count.recentlyPlayed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Authorized Lyrics Moderation */}
            <div className="rounded-3xl bg-[#171020] border border-white/[0.07] p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#F7F4FF] flex items-center gap-2">
                <Mic2 className="w-4 h-4 text-[#A855F7]" /> Authorized Lyrics Moderation
              </h2>
              {lyricsQueue?.length ? (
                <div className="space-y-2">
                  {lyricsQueue.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#090710] border border-white/[0.05] text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[#F7F4FF]">
                          {item.titleHint || item.videoId} — {item.label}
                        </p>
                        <p className="text-[11px] text-[#A196B5]">
                          Status: {item.status} • {item.attribution}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => handleReviewLyrics(item.id, 'APPROVE')}
                          className="px-3 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          onClick={() => handleReviewLyrics(item.id, 'REJECT')}
                          className="px-3 py-1 rounded-lg bg-rose-500/20 text-rose-300 inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#A196B5]">No lyrics pending moderation.</p>
              )}
            </div>
          </div>
        )}
      </RequireAuth>
    </AppShell>
  );
}
