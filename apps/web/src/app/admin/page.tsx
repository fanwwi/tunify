'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ShieldCheck,
  Activity,
  Users,
  Mic2,
  RefreshCw,
  Check,
  X,
  AlertTriangle,
  Database,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { ErrorState } from '@/components/ui/StateViews';
import { useAuthStore } from '@/store/auth-store';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api';

interface CacheAnalyticsData {
  totalCacheEntries: number;
  searchCacheHits: number;
  discoveryCacheHits: number;
  smartShuffleCacheHits: number;
  userCacheHits: number;
  videoMetaCacheHits: number;
  cacheMisses: number;
  cacheHitRate: number;
  youtubeApiCallsSaved: number;
  deduplicatedRequests: number;
  redisConnectionStatus: 'connected' | 'in-memory-fallback';
  redisMemoryUsage: string;
  expiredCacheEntries: number;
  cacheEvictions: number;
  cacheErrors: number;
}

interface GoogleTelemetryData {
  serverKeyConfigured: boolean;
  dateKey: string;
  requestsSentToday: number;
  estimatedUnitsSentToday: number;
  searchListCallsToday: number;
  errors429Today: number;
  quotaExhaustedToday: boolean;
  last429At: string | null;
  methodBreakdown: Record<string, { calls: number; units: number }>;
  resetScheduleNote: string;
}

interface TunifyLimitsData {
  configuredDailyBudget: number;
  safeSoftLimitUnits: number;
  safeSearchQueriesPerDayCap: number;
  internalSearchBudgetRemaining: number;
  internalUnitsBudgetRemaining: number;
  softLimitActive: boolean;
}

export default function AdminDashboardPage() {
  const { user } = useAuthStore();
  const { toast, notifyError } = useToast();
  const queryClient = useQueryClient();
  const [clearingScope, setClearingScope] = useState<string | null>(null);

  const { data: analytics, isError: analyticsError, error: analyticsErrObj, refetch: refetchAnalytics } = useQuery({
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
        googleApiTelemetry: GoogleTelemetryData;
        tunifyInternalLimits: TunifyLimitsData;
        cacheAnalytics: CacheAnalyticsData;
        infrastructure: { redisConnected: boolean };
      }>('/admin/analytics'),
    enabled: user?.role === 'ADMIN',
    staleTime: 10_000,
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

  const handleClearScope = async (
    endpoint: string,
    label: string,
  ) => {
    setClearingScope(endpoint);
    try {
      const res = await apiFetch<{ clearedEntries: number }>(`/admin/cache/${endpoint}`, {
        method: 'POST',
      });
      toast(`${label} cleared (${res.clearedEntries} entries removed)`, 'success');
      queryClient.invalidateQueries({ queryKey: ['admin-analytics'] });
    } catch (err) {
      notifyError(err, 'admin');
    } finally {
      setClearingScope(null);
    }
  };

  const handleReviewLyrics = async (id: string, decision: 'APPROVE' | 'REJECT') => {
    try {
      await apiFetch(`/lyrics/admin/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      queryClient.invalidateQueries({ queryKey: ['admin-lyrics-queue'] });
      toast(`Lyrics ${decision.toLowerCase()}d`, 'success');
    } catch (err) {
      notifyError(err, 'admin');
    }
  };

  const cacheStats = analytics?.cacheAnalytics;
  const googleStats = analytics?.googleApiTelemetry;
  const internalLimits = analytics?.tunifyInternalLimits;

  return (
    <AppShell>
      <RequireAuth allowedRoles={['ADMIN']}>
        <div className="space-y-6">
          {analyticsError && (
            <ErrorState error={analyticsErrObj} context="admin" onRetry={() => refetchAnalytics()} />
          )}
            <div>
              <p className="text-[11px] font-semibold text-amber-300/85 uppercase tracking-[0.16em]">
                Administration
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#F7F4FF] mt-1 tracking-tight">
                Cache &amp; YouTube Telemetry
              </h1>
            </div>

            {/* 1. GLOBAL CACHE ANALYTICS */}
            {cacheStats && (
              <div className="rounded-3xl bg-white/[0.025] p-6 space-y-5 tunify-glow-soft">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-[#F7F4FF]">
                      Global Music Cache
                    </h2>
                    <p className="text-xs text-[#A196B5] mt-0.5">
                      Shared cache with stampede protection, deduplication, and isolated user namespaces.
                    </p>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-medium leading-none ${
                      cacheStats.redisConnectionStatus === 'connected'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    Redis: {cacheStats.redisConnectionStatus} · {cacheStats.redisMemoryUsage}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
                  {[
                    { label: 'Total Cache Entries', value: cacheStats.totalCacheEntries, accent: 'text-[#F7F4FF]' },
                    { label: 'Cache Hit Rate', value: `${cacheStats.cacheHitRate}%`, accent: 'text-emerald-300' },
                    { label: 'YouTube Calls Saved', value: cacheStats.youtubeApiCallsSaved, accent: 'text-[#D8B4FE]' },
                    { label: 'Deduplicated Requests', value: cacheStats.deduplicatedRequests, accent: 'text-[#A855F7]' },
                    { label: 'Cache Misses', value: cacheStats.cacheMisses, accent: 'text-[#F7F4FF]' },
                    { label: 'Search Cache Hits', value: cacheStats.searchCacheHits, accent: 'text-[#D8B4FE]' },
                    { label: 'Discovery Cache Hits', value: cacheStats.discoveryCacheHits, accent: 'text-[#D8B4FE]' },
                    { label: 'Smart Shuffle Hits', value: cacheStats.smartShuffleCacheHits, accent: 'text-[#D8B4FE]' },
                    { label: 'User Cache Hits', value: cacheStats.userCacheHits, accent: 'text-[#D8B4FE]' },
                    {
                      label: 'Expired / Evicted / Err',
                      value: `${cacheStats.expiredCacheEntries} / ${cacheStats.cacheEvictions} / ${cacheStats.cacheErrors}`,
                      accent: cacheStats.cacheErrors > 0 ? 'text-rose-400' : 'text-[#A196B5]',
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-2xl bg-white/[0.03] p-3.5"
                    >
                      <p className="text-[#A196B5] text-[11px]">{item.label}</p>
                      <p className={`text-lg font-bold mt-1 ${item.accent}`}>{item.value}</p>
                    </div>
                  ))}
                </div>

                {/* Safe Admin Cache Actions */}
                <div className="pt-2 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A196B5]">
                      Public Cache Controls
                    </span>
                    <span className="text-[11px] text-emerald-300/85">
                      Never deletes users, favorites, playlists, history, or preferences
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { ep: 'clear-search', label: 'Clear Search Cache' },
                      { ep: 'clear-discovery', label: 'Clear Discovery Cache' },
                      { ep: 'clear-recommendations', label: 'Clear Recommendation Cache' },
                      { ep: 'clear-expired', label: 'Clear Expired Cache' },
                      { ep: 'clear-public', label: 'Clear All Public Cache' },
                    ].map((btn) => (
                      <button
                        type="button"
                        key={btn.ep}
                        onClick={() => handleClearScope(btn.ep, btn.label)}
                        disabled={clearingScope !== null}
                        className="px-4 py-2 rounded-full bg-white/[0.055] hover:bg-[#7C3AED] text-xs font-medium leading-none text-white inline-flex items-center gap-2 transition disabled:opacity-50"
                      >
                        {clearingScope === btn.ep ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5 text-[#D8B4FE] shrink-0" />
                        )}
                        <span>{btn.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 2. REAL GOOGLE API TELEMETRY vs TUNIFY INTERNAL SAFETY GUARDRAILS */}
            {googleStats && internalLimits && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-3xl bg-white/[0.025] p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[#F7F4FF]">
                      Observed YouTube API Calls ({googleStats.dateKey})
                    </h2>
                    {googleStats.quotaExhaustedToday && (
                      <span className="px-2.5 py-1 rounded-full bg-rose-500/20 text-rose-300 text-[10px] font-semibold leading-none inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>429 Circuit Open</span>
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#A196B5]">
                    Actual outbound requests sent by this server. API key is server-only.
                  </p>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl bg-white/[0.03] p-3">
                      <p className="text-[#A196B5]">Outbound Calls Today</p>
                      <p className="text-lg font-bold text-[#F7F4FF] mt-0.5">
                        {googleStats.requestsSentToday}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/[0.03] p-3">
                      <p className="text-[#A196B5]">search.list Calls</p>
                      <p className="text-lg font-bold text-[#D8B4FE] mt-0.5">
                        {googleStats.searchListCallsToday}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/[0.03] p-3">
                      <p className="text-[#A196B5]">Est. Units Sent</p>
                      <p className="text-lg font-bold text-[#F7F4FF] mt-0.5">
                        {googleStats.estimatedUnitsSentToday.toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/[0.03] p-3">
                      <p className="text-[#A196B5]">HTTP 429 Errors</p>
                      <p
                        className={`text-lg font-bold mt-0.5 ${
                          googleStats.errors429Today > 0 ? 'text-rose-400' : 'text-emerald-300'
                        }`}
                      >
                        {googleStats.errors429Today}
                      </p>
                    </div>
                  </div>
                  {Object.keys(googleStats.methodBreakdown || {}).length > 0 && (
                    <div className="space-y-1 pt-1 text-[11px]">
                      {Object.entries(googleStats.methodBreakdown).map(([method, stats]) => (
                        <div
                          key={method}
                          className="flex justify-between px-3 py-1.5 rounded-lg bg-white/[0.03]"
                        >
                          <span className="font-mono text-[#D8B4FE]">{method}</span>
                          <span className="text-[#F7F4FF]">
                            {stats.calls} calls · ~{stats.units} u
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-3xl bg-white/[0.025] p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-[#F7F4FF]">
                    TUNIFY Internal Guardrails
                  </h2>
                  <p className="text-[11px] text-[#A196B5]">
                    Internal app-level caps configured to stay below Google&apos;s daily quota.
                  </p>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl bg-white/[0.03] p-3">
                      <p className="text-[#A196B5]">Soft Limit</p>
                      <p className="text-lg font-bold text-[#D8B4FE] mt-0.5">
                        {internalLimits.safeSoftLimitUnits.toLocaleString()} u
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/[0.03] p-3">
                      <p className="text-[#A196B5]">Budget Left</p>
                      <p className="text-lg font-bold text-[#F7F4FF] mt-0.5">
                        {internalLimits.internalUnitsBudgetRemaining.toLocaleString()} u
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/[0.03] p-3">
                      <p className="text-[#A196B5]">Daily Search Cap</p>
                      <p className="text-lg font-bold text-[#F7F4FF] mt-0.5">
                        {googleStats.searchListCallsToday} / {internalLimits.safeSearchQueriesPerDayCap}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/[0.03] p-3">
                      <p className="text-[#A196B5]">Status</p>
                      <p
                        className={`text-sm font-bold mt-1 ${
                          internalLimits.softLimitActive ? 'text-amber-300' : 'text-emerald-300'
                        }`}
                      >
                        {internalLimits.softLimitActive ? 'Paused (Safe Cap)' : 'Healthy'}
                      </p>
                    </div>
                  </div>
                  <p className="text-[11px] text-[#A196B5]/80">{googleStats.resetScheduleNote}</p>
                </div>
              </div>
            )}

            {/* Platform Totals */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Users', value: analytics?.totals.users ?? 0 },
                { label: 'Playlists', value: analytics?.totals.playlists ?? 0 },
                { label: 'Favorite Songs', value: analytics?.totals.favoriteSongs ?? 0 },
                { label: 'Listening Events', value: analytics?.totals.listeningEvents ?? 0 },
              ].map((k) => (
                <div key={k.label} className="rounded-2xl bg-white/[0.025] p-4">
                  <p className="text-xs text-[#A196B5]">{k.label}</p>
                  <p className="text-2xl font-bold text-[#F7F4FF] mt-1">{k.value}</p>
                </div>
              ))}
            </div>

            {/* Users Table */}
            <div className="rounded-3xl bg-white/[0.025] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#F7F4FF]">
                Users ({usersData?.items?.length || 0})
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-[#A196B5]">
                    <tr>
                      <th className="py-2 pr-4 font-medium">User</th>
                      <th className="py-2 pr-4 font-medium">Role</th>
                      <th className="py-2 pr-4 font-medium">Playlists</th>
                      <th className="py-2 pr-4 font-medium">Favorites</th>
                      <th className="py-2 font-medium">Plays</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(usersData?.items || []).map((u) => (
                      <tr key={u.id} className="hover:bg-white/[0.025] transition">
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
            <div className="rounded-3xl bg-white/[0.025] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#F7F4FF]">
                Authorized Lyrics Moderation
              </h2>
              {lyricsQueue?.length ? (
                <div className="space-y-2">
                  {lyricsQueue.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-white/[0.03] text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[#F7F4FF]">
                          {item.titleHint || item.videoId} — {item.label}
                        </p>
                        <p className="text-[11px] text-[#A196B5]">
                          Status: {item.status} · {item.attribution}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleReviewLyrics(item.id, 'APPROVE')}
                          className="px-3 py-1.5 rounded-full bg-emerald-500/18 text-emerald-300 leading-none inline-flex items-center gap-1.5"
                        >
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewLyrics(item.id, 'REJECT')}
                          className="px-3 py-1.5 rounded-full bg-rose-500/18 text-rose-300 leading-none inline-flex items-center gap-1.5"
                        >
                          <X className="w-3.5 h-3.5 shrink-0" />
                          <span>Reject</span>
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
      </RequireAuth>
    </AppShell>
  );
}
