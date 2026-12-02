'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ShieldCheck,
  Users,
  Music,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Trash2,
  Database,
  Flag,
  FileText,
  Plus,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { useToast } from '@/components/providers/ToastProvider';
import { formatCompactNumber, formatRelativeDate } from '@/lib/format';
import type { Genre } from '@/types';

type AdminTab =
  | 'overview'
  | 'releases'
  | 'lyrics'
  | 'users'
  | 'artists'
  | 'tracks'
  | 'genres'
  | 'playlists'
  | 'ingestion'
  | 'reports'
  | 'audit';

export default function AdminDashboardPage() {
  const { user } = useAuthStore();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [newGenreName, setNewGenreName] = useState('');
  const [newGenreColor, setNewGenreColor] = useState('#A855F7');
  const [ingesting, setIngesting] = useState(false);

  const isAdmin = user?.role === 'ADMIN';

  const { data: analytics } = useQuery({
    queryKey: ['admin-analytics'],
    queryFn: () =>
      apiFetch<{
        totals: Record<string, number>;
        infrastructure: { redisConnected: boolean };
      }>('/admin/analytics'),
    enabled: isAdmin,
  });

  const { data: releases } = useQuery({
    queryKey: ['admin-releases'],
    queryFn: () =>
      apiFetch<
        Array<{
          id: string;
          title: string;
          status: string;
          releaseType: string;
          submittedAt: string;
          artist: { name: string };
          reviewNotes?: string | null;
        }>
      >('/admin/releases'),
    enabled: isAdmin && tab === 'releases',
  });

  const { data: lyricsQueue } = useQuery({
    queryKey: ['admin-lyrics'],
    queryFn: () =>
      apiFetch<
        Array<{
          id: string;
          language: string;
          label: string;
          format: string;
          status: string;
          sourceProvider: string;
          content: string;
          track: { id: string; title: string; artist: { name: string } };
          submittedBy?: { email: string } | null;
        }>
      >('/lyrics/admin/queue'),
    enabled: isAdmin && tab === 'lyrics',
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
          createdAt: string;
          profile?: { username: string; displayName: string } | null;
        }>;
      }>('/admin/users'),
    enabled: isAdmin && tab === 'users',
  });

  const { data: artistsData } = useQuery({
    queryKey: ['admin-artists'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          name: string;
          verified: boolean;
          monthlyListeners: number;
          _count: { tracks: number; albums: number; followers: number };
        }>;
      }>('/admin/artists'),
    enabled: isAdmin && tab === 'artists',
  });

  const { data: tracksData } = useQuery({
    queryKey: ['admin-tracks'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          title: string;
          status: string;
          playCount: number;
          sourceProvider: string;
          licenseType: string;
          artist: { name: string };
        }>;
      }>('/admin/tracks'),
    enabled: isAdmin && tab === 'tracks',
  });

  const { data: genresList } = useQuery({
    queryKey: ['genres-list'],
    queryFn: () => apiFetch<Genre[]>('/catalog/genres'),
    enabled: isAdmin && tab === 'genres',
  });

  const { data: playlistsData } = useQuery({
    queryKey: ['admin-playlists'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          title: string;
          isPublic: boolean;
          isEditorial: boolean;
          owner: { email: string };
          _count: { tracks: number; followers: number };
        }>;
      }>('/admin/playlists'),
    enabled: isAdmin && tab === 'playlists',
  });

  const { data: ingestionData } = useQuery({
    queryKey: ['admin-ingestion'],
    queryFn: () =>
      apiFetch<{
        sources: Array<{
          id: string;
          name: string;
          providerKey: string;
          isEnabled: boolean;
          licenseDefault: string;
          lastSyncAt?: string | null;
          trackCount: number;
        }>;
        jobs: Array<{
          id: string;
          status: string;
          tracksImported: number;
          tracksUpdated: number;
          tracksFailed: number;
          logSummary?: string | null;
          startedAt: string;
          source: { name: string };
        }>;
      }>('/admin/ingestion'),
    enabled: isAdmin && tab === 'ingestion',
  });

  const { data: reportsData } = useQuery({
    queryKey: ['admin-reports'],
    queryFn: () =>
      apiFetch<
        Array<{
          id: string;
          targetType: string;
          targetId: string;
          reason: string;
          status: string;
          createdAt: string;
          reporter: { email: string };
        }>
      >('/admin/reports'),
    enabled: isAdmin && tab === 'reports',
  });

  const { data: auditData } = useQuery({
    queryKey: ['admin-audit'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          action: string;
          entityType: string;
          entityId?: string | null;
          createdAt: string;
          actor?: { email: string; role: string } | null;
        }>;
      }>('/admin/audit-logs'),
    enabled: isAdmin && tab === 'audit',
  });

  const reviewRelease = async (id: string, decision: 'APPROVE' | 'REJECT') => {
    try {
      await apiFetch(`/admin/releases/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          reviewNotes: decision === 'APPROVE' ? 'Approved by admin' : 'Does not meet guidelines',
        }),
      });
      queryClient.invalidateQueries({ queryKey: ['admin-releases'] });
      queryClient.invalidateQueries({ queryKey: ['admin-analytics'] });
      toast(`Release ${decision.toLowerCase()}d`, 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const triggerIngestion = async (providerKey?: string) => {
    setIngesting(true);
    try {
      await apiFetch('/admin/ingestion/run', {
        method: 'POST',
        body: JSON.stringify({ providerKey, limit: 30 }),
      });
      queryClient.invalidateQueries({ queryKey: ['admin-ingestion'] });
      queryClient.invalidateQueries({ queryKey: ['admin-analytics'] });
      toast('Catalog ingestion job completed!', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setIngesting(false);
    }
  };

  const createGenre = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGenreName.trim()) return;
    try {
      await apiFetch('/admin/genres', {
        method: 'POST',
        body: JSON.stringify({ name: newGenreName.trim(), color: newGenreColor }),
      });
      setNewGenreName('');
      queryClient.invalidateQueries({ queryKey: ['genres-list'] });
      toast('Genre created', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  return (
    <AppShell>
      {!isAdmin ? (
        <div className="rounded-3xl bg-[#171020] border border-rose-500/20 p-12 text-center max-w-lg mx-auto mt-12">
          <ShieldCheck className="w-10 h-10 text-rose-400 mx-auto mb-3" />
          <h1 className="text-2xl font-bold text-[#F7F4FF]">Restricted Administrator Area</h1>
          <p className="text-sm text-[#A196B5] mt-2 mb-6">
            Strict role-based access control: only accounts with the ADMIN role may access platform
            moderation and ingestion controls.
          </p>
          <Link
            href="/login"
            className="px-6 py-3 rounded-full bg-[#7C3AED] text-[#F7F4FF] text-sm font-semibold"
          >
            Sign In as Admin
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-300 flex items-center gap-1.5 mb-1">
              <ShieldCheck className="w-3.5 h-3.5" /> Role-Protected Administration
            </p>
            <h1 className="text-3xl font-bold text-[#F7F4FF]">TUNIFY Admin Dashboard</h1>
          </div>

          {/* Navigation Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-white/[0.08] pb-3">
            {(
              [
                ['overview', 'Analytics'],
                ['releases', 'Approvals'],
                ['lyrics', 'Lyrics Review'],
                ['users', 'Users'],
                ['artists', 'Artists'],
                ['tracks', 'Tracks'],
                ['genres', 'Genres'],
                ['playlists', 'Playlists'],
                ['ingestion', 'Catalog Ingestion'],
                ['reports', 'Reports'],
                ['audit', 'Audit Logs'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                  tab === id
                    ? 'bg-[#7C3AED] text-[#F7F4FF]'
                    : 'bg-[#1E162A] text-[#A196B5] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* OVERVIEW */}
          {tab === 'overview' && analytics && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              {[
                ['Users', analytics.totals.users],
                ['Artists', analytics.totals.artists],
                ['Albums', analytics.totals.albums],
                ['Published Tracks', analytics.totals.publishedTracks],
                ['Pending Tracks', analytics.totals.pendingTracks],
                ['Total Streams', formatCompactNumber(analytics.totals.totalPlays)],
                ['Playlists', analytics.totals.playlists],
                ['Pending Releases', analytics.totals.pendingReleases],
                ['Open Reports', analytics.totals.openReports],
                ['Cache Layer', analytics.infrastructure.redisConnected ? 'Redis' : 'Memory Fallback'],
              ].map(([label, val]) => (
                <div
                  key={String(label)}
                  className="rounded-2xl bg-[#171020] border border-white/[0.06] p-4"
                >
                  <p className="text-xs text-[#A196B5]">{label}</p>
                  <p className="text-2xl font-bold text-[#F7F4FF] mt-1">{val}</p>
                </div>
              ))}
            </div>
          )}

          {/* RELEASE APPROVALS */}
          {tab === 'releases' && (
            <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5 space-y-3">
              <h2 className="text-base font-bold text-[#F7F4FF]">Artist Release Approval Queue</h2>
              {!releases?.length ? (
                <p className="text-xs text-[#A196B5] py-8 text-center">
                  No artist release submissions yet.
                </p>
              ) : (
                releases.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#1E162A]"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#F7F4FF]">
                        {r.title}{' '}
                        <span className="text-xs font-normal text-[#A196B5]">
                          by {r.artist.name} ({r.releaseType})
                        </span>
                      </p>
                      <p className="text-xs text-[#A196B5]">
                        Submitted {formatRelativeDate(r.submittedAt)} • Status: {r.status}
                      </p>
                    </div>
                    {r.status === 'PENDING_APPROVAL' && (
                      <div className="flex gap-2">
                        <button
                          onClick={() => reviewRelease(r.id, 'APPROVE')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve & Publish
                        </button>
                        <button
                          onClick={() => reviewRelease(r.id, 'REJECT')}
                          className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* LYRICS REVIEW */}
          {tab === 'lyrics' && (
            <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5 space-y-3">
              <h2 className="text-base font-bold text-[#F7F4FF]">
                Synchronized Lyrics Moderation Queue
              </h2>
              {!lyricsQueue?.length ? (
                <p className="text-xs text-[#A196B5] py-8 text-center">No lyrics records yet.</p>
              ) : (
                lyricsQueue.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl bg-[#1E162A] space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm text-[#F7F4FF]">
                          {item.track.title} — {item.track.artist.name}
                        </p>
                        <p className="text-[#A196B5]">
                          {item.label} ({item.format}) • Source: {item.sourceProvider} • Status:{' '}
                          <span className="text-[#A855F7] font-semibold">{item.status}</span>
                        </p>
                      </div>
                      {item.status === 'PENDING_APPROVAL' && (
                        <div className="flex gap-2">
                          <button
                            onClick={async () => {
                              await apiFetch(`/lyrics/admin/${item.id}/review`, {
                                method: 'POST',
                                body: JSON.stringify({ decision: 'APPROVE' }),
                              });
                              queryClient.invalidateQueries({ queryKey: ['admin-lyrics'] });
                              toast('Lyrics approved and published', 'success');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 font-semibold"
                          >
                            Approve
                          </button>
                          <button
                            onClick={async () => {
                              await apiFetch(`/lyrics/admin/${item.id}/review`, {
                                method: 'POST',
                                body: JSON.stringify({ decision: 'REJECT' }),
                              });
                              queryClient.invalidateQueries({ queryKey: ['admin-lyrics'] });
                              toast('Lyrics rejected', 'info');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-rose-500/20 text-rose-300 font-semibold"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                    <pre className="p-2.5 rounded-lg bg-[#090710] text-[11px] text-[#A196B5] max-h-24 overflow-y-auto whitespace-pre-wrap">
                      {item.content.slice(0, 350)}
                    </pre>
                  </div>
                ))
              )}
            </div>
          )}

          {/* USERS */}
          {tab === 'users' && (
            <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5 space-y-2.5">
              <h2 className="text-base font-bold text-[#F7F4FF] flex items-center gap-2 mb-3">
                <Users className="w-4 h-4 text-[#A855F7]" /> User Accounts
              </h2>
              {usersData?.items.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#1E162A] text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#F7F4FF]">
                      {u.profile?.displayName || u.email}{' '}
                      <span className="text-[#A196B5] font-normal">({u.email})</span>
                    </p>
                    <p className="text-[#A196B5]">
                      @{u.profile?.username || '—'} • {u.isActive ? 'Active' : 'Suspended'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={u.role}
                      onChange={async (e) => {
                        await apiFetch(`/admin/users/${u.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ role: e.target.value }),
                        });
                        queryClient.invalidateQueries({ queryKey: ['admin-users'] });
                        toast('User role updated', 'success');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#090710] border border-white/10 text-xs text-white"
                    >
                      <option value="USER">USER</option>
                      <option value="ARTIST">ARTIST</option>
                      <option value="ADMIN">ADMIN</option>
                    </select>
                    <button
                      onClick={async () => {
                        await apiFetch(`/admin/users/${u.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ isActive: !u.isActive }),
                        });
                        queryClient.invalidateQueries({ queryKey: ['admin-users'] });
                        toast(u.isActive ? 'User suspended' : 'User reactivated', 'info');
                      }}
                      className={`px-3 py-1 rounded-lg font-medium ${
                        u.isActive
                          ? 'bg-rose-500/15 text-rose-300'
                          : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {u.isActive ? 'Suspend' : 'Activate'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ARTISTS */}
          {tab === 'artists' && (
            <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5 space-y-2.5">
              {artistsData?.items.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#1E162A] text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#F7F4FF]">{a.name}</p>
                    <p className="text-[#A196B5]">
                      {a._count.tracks} tracks • {a._count.albums} albums •{' '}
                      {formatCompactNumber(a.monthlyListeners)} listeners
                    </p>
                  </div>
                  <button
                    onClick={async () => {
                      await apiFetch(`/admin/artists/${a.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ verified: !a.verified }),
                      });
                      queryClient.invalidateQueries({ queryKey: ['admin-artists'] });
                      toast('Artist verification updated', 'success');
                    }}
                    className={`px-3 py-1.5 rounded-lg font-semibold ${
                      a.verified
                        ? 'bg-[#7C3AED]/20 text-[#A855F7]'
                        : 'bg-white/10 text-[#A196B5]'
                    }`}
                  >
                    {a.verified ? 'Verified ✓' : 'Verify Artist'}
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* TRACKS */}
          {tab === 'tracks' && (
            <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5 space-y-2.5">
              <h2 className="text-base font-bold text-[#F7F4FF] flex items-center gap-2 mb-3">
                <Music className="w-4 h-4 text-[#A855F7]" /> Track Catalog Moderation
              </h2>
              {tracksData?.items.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#1E162A] text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#F7F4FF] truncate">{t.title}</p>
                    <p className="text-[#A196B5]">
                      {t.artist.name} • {t.sourceProvider} • {t.licenseType} • {t.playCount} plays
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={t.status}
                      onChange={async (e) => {
                        await apiFetch(`/admin/tracks/${t.id}/status`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: e.target.value }),
                        });
                        queryClient.invalidateQueries({ queryKey: ['admin-tracks'] });
                        toast('Track status updated', 'success');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#090710] border border-white/10 text-xs text-white"
                    >
                      <option value="PUBLISHED">PUBLISHED</option>
                      <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
                      <option value="REJECTED">REJECTED</option>
                      <option value="ARCHIVED">ARCHIVED</option>
                    </select>
                    <button
                      onClick={async () => {
                        if (!confirm(`Delete "${t.title}"?`)) return;
                        await apiFetch(`/admin/tracks/${t.id}`, { method: 'DELETE' });
                        queryClient.invalidateQueries({ queryKey: ['admin-tracks'] });
                        toast('Track deleted', 'info');
                      }}
                      className="p-1.5 text-[#A196B5] hover:text-rose-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* GENRES */}
          {tab === 'genres' && (
            <div className="space-y-4">
              <form
                onSubmit={createGenre}
                className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5 flex flex-wrap items-center gap-3"
              >
                <input
                  required
                  value={newGenreName}
                  onChange={(e) => setNewGenreName(e.target.value)}
                  placeholder="New genre name"
                  className="px-3.5 py-2 rounded-xl bg-[#090710] border border-white/10 text-xs text-white"
                />
                <input
                  type="color"
                  value={newGenreColor}
                  onChange={(e) => setNewGenreColor(e.target.value)}
                  className="w-10 h-9 rounded-lg bg-transparent border border-white/10 cursor-pointer"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#7C3AED] text-[#F7F4FF] text-xs font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Genre
                </button>
              </form>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {genresList?.map((g) => (
                  <div
                    key={g.id}
                    className="rounded-xl bg-[#1E162A] p-4 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-4 h-4 rounded-full" style={{ backgroundColor: g.color }} />
                      <div>
                        <p className="text-sm font-semibold text-[#F7F4FF]">{g.name}</p>
                        <p className="text-xs text-[#A196B5]">{g._count?.tracks ?? 0} tracks</p>
                      </div>
                    </div>
                    <button
                      onClick={async () => {
                        await apiFetch(`/admin/genres/${g.id}`, { method: 'DELETE' });
                        queryClient.invalidateQueries({ queryKey: ['genres-list'] });
                        toast('Genre removed', 'info');
                      }}
                      className="text-[#A196B5] hover:text-rose-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* PLAYLISTS */}
          {tab === 'playlists' && (
            <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5 space-y-2.5">
              {playlistsData?.items.map((pl) => (
                <div
                  key={pl.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#1E162A] text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#F7F4FF]">{pl.title}</p>
                    <p className="text-[#A196B5]">
                      Owner: {pl.owner.email} • {pl._count.tracks} tracks •{' '}
                      {pl._count.followers} followers
                    </p>
                  </div>
                  <button
                    onClick={async () => {
                      await apiFetch(`/admin/playlists/${pl.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ isEditorial: !pl.isEditorial }),
                      });
                      queryClient.invalidateQueries({ queryKey: ['admin-playlists'] });
                      toast('Editorial badge updated', 'success');
                    }}
                    className={`px-3 py-1.5 rounded-lg font-semibold ${
                      pl.isEditorial
                        ? 'bg-[#7C3AED]/20 text-[#A855F7]'
                        : 'bg-white/10 text-[#A196B5]'
                    }`}
                  >
                    {pl.isEditorial ? 'Editorial ★' : 'Mark Editorial'}
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* INGESTION */}
          {tab === 'ingestion' && ingestionData && (
            <div className="space-y-6">
              <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <h2 className="text-base font-bold text-[#F7F4FF] flex items-center gap-2">
                    <Database className="w-4 h-4 text-[#A855F7]" /> Configured Audio Sources
                  </h2>
                  <button
                    disabled={ingesting}
                    onClick={() => triggerIngestion('internet_archive')}
                    className="px-4 py-2 rounded-xl bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${ingesting ? 'animate-spin' : ''}`} />
                    {ingesting ? 'Ingesting...' : 'Sync Internet Archive (+30)'}
                  </button>
                </div>

                <div className="grid md:grid-cols-2 gap-3">
                  {ingestionData.sources.map((s) => (
                    <div key={s.id} className="p-4 rounded-xl bg-[#1E162A] space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-sm text-[#F7F4FF]">{s.name}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            s.isEnabled
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-white/10 text-[#A196B5]'
                          }`}
                        >
                          {s.isEnabled ? 'Enabled' : 'API Key Needed'}
                        </span>
                      </div>
                      <p className="text-[#A196B5]">License: {s.licenseDefault}</p>
                      <p className="text-[#A855F7] font-medium">
                        {s.trackCount} tracks in catalog • Last sync:{' '}
                        {s.lastSyncAt ? formatRelativeDate(s.lastSyncAt) : 'Never'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5 space-y-2.5">
                <h2 className="text-base font-bold text-[#F7F4FF] mb-2">Recent Ingestion Jobs</h2>
                {ingestionData.jobs.map((j) => (
                  <div key={j.id} className="p-3 rounded-xl bg-[#1E162A] text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#F7F4FF]">{j.source.name}</span>
                      <span className="text-[#A855F7] font-semibold">{j.status}</span>
                    </div>
                    <p className="text-[#A196B5]">
                      Imported: {j.tracksImported} • Updated: {j.tracksUpdated} • Failed:{' '}
                      {j.tracksFailed} • {formatRelativeDate(j.startedAt)}
                    </p>
                    {j.logSummary && <p className="text-[11px] text-[#A196B5]">{j.logSummary}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* REPORTS */}
          {tab === 'reports' && (
            <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5 space-y-2.5">
              <h2 className="text-base font-bold text-[#F7F4FF] flex items-center gap-2 mb-2">
                <Flag className="w-4 h-4 text-[#A855F7]" /> Content Moderation Reports
              </h2>
              {!reportsData?.length ? (
                <p className="text-xs text-[#A196B5] py-8 text-center">No open reports.</p>
              ) : (
                reportsData.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#1E162A] text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#F7F4FF]">
                        [{r.targetType}] {r.reason}
                      </p>
                      <p className="text-[#A196B5]">
                        Reported by {r.reporter.email} • Status: {r.status}
                      </p>
                    </div>
                    {r.status === 'OPEN' && (
                      <div className="flex gap-2">
                        <button
                          onClick={async () => {
                            await apiFetch(`/admin/reports/${r.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ status: 'RESOLVED' }),
                            });
                            queryClient.invalidateQueries({ queryKey: ['admin-reports'] });
                            toast('Report resolved', 'success');
                          }}
                          className="px-3 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 font-semibold"
                        >
                          Resolve
                        </button>
                        <button
                          onClick={async () => {
                            await apiFetch(`/admin/reports/${r.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ status: 'DISMISSED' }),
                            });
                            queryClient.invalidateQueries({ queryKey: ['admin-reports'] });
                            toast('Report dismissed', 'info');
                          }}
                          className="px-3 py-1 rounded-lg bg-white/10 text-[#A196B5]"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* AUDIT LOGS */}
          {tab === 'audit' && (
            <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5 space-y-2">
              <h2 className="text-base font-bold text-[#F7F4FF] flex items-center gap-2 mb-3">
                <FileText className="w-4 h-4 text-[#A855F7]" /> Security & Admin Audit Logs
              </h2>
              {auditData?.items.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-[#1E162A] text-xs"
                >
                  <div>
                    <span className="font-mono text-[#A855F7] font-semibold">{log.action}</span>{' '}
                    <span className="text-[#A196B5]">
                      on {log.entityType} {log.entityId ? `(${log.entityId.slice(0, 10)})` : ''}
                    </span>
                  </div>
                  <div className="text-[#A196B5]">
                    {log.actor?.email || 'system'} • {formatRelativeDate(log.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
