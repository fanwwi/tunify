'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Upload,
  Save,
  Lock,
  Sliders,
  MailCheck,
  MonitorSmartphone,
  Trash2,
  LogOut,
  CheckCircle2,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { useToast } from '@/components/providers/ToastProvider';
import { formatRelativeDate } from '@/lib/format';
import type { Genre, User, UserPreference } from '@/types';

interface SessionItem {
  id: string;
  userAgent: string;
  ipAddress: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export default function SettingsPage() {
  const router = useRouter();
  const { user, setUser, clearAuth } = useAuthStore();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [country, setCountry] = useState('');

  const [audioQuality, setAudioQuality] = useState('high');
  const [explicitFilter, setExplicitFilter] = useState(false);
  const [autoplay, setAutoplay] = useState(true);
  const [crossfadeSeconds, setCrossfadeSeconds] = useState(0);
  const [favoriteGenreIds, setFavoriteGenreIds] = useState<string[]>([]);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [verifyToken, setVerifyToken] = useState('');
  const [devVerifyToken, setDevVerifyToken] = useState<string | null>(null);
  const [deletePassword, setDeletePassword] = useState('');

  const { data: genres } = useQuery({
    queryKey: ['genres-list'],
    queryFn: () => apiFetch<Genre[]>('/catalog/genres'),
  });

  const { data: prefs } = useQuery({
    queryKey: ['user-preferences', user?.id],
    queryFn: () => apiFetch<UserPreference>('/users/me/preferences'),
    enabled: Boolean(user),
  });

  const { data: sessions } = useQuery({
    queryKey: ['auth-sessions', user?.id],
    queryFn: () => apiFetch<SessionItem[]>('/auth/sessions'),
    enabled: Boolean(user),
  });

  useEffect(() => {
    if (user?.profile) {
      setDisplayName(user.profile.displayName || '');
      setUsername(user.profile.username || '');
      setBio(user.profile.bio || '');
      setCountry(user.profile.country || '');
    }
  }, [user]);

  useEffect(() => {
    if (prefs) {
      setAudioQuality(prefs.audioQuality);
      setExplicitFilter(prefs.explicitFilter);
      setAutoplay(prefs.autoplay);
      setCrossfadeSeconds(prefs.crossfadeSeconds);
      setFavoriteGenreIds(prefs.favoriteGenreIds || []);
    }
  }, [prefs]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/users/me/profile', {
        method: 'PATCH',
        body: JSON.stringify({ displayName, username, bio, country }),
      });
      const me = await apiFetch<User>('/auth/me');
      setUser(me);
      toast('Profile updated', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      await apiFetch('/users/me/avatar', { method: 'POST', body: fd });
      const me = await apiFetch<User>('/auth/me');
      setUser(me);
      toast('Avatar updated', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/users/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify({
          audioQuality,
          explicitFilter,
          autoplay,
          crossfadeSeconds,
          favoriteGenreIds,
        }),
      });
      queryClient.invalidateQueries({ queryKey: ['user-preferences'] });
      queryClient.invalidateQueries({ queryKey: ['home-feed'] });
      toast('Preferences saved across devices!', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      toast('Password updated successfully', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleRequestVerification = async () => {
    try {
      const res = await apiFetch<{ message: string; devVerificationToken?: string }>(
        '/auth/request-verification',
        { method: 'POST' },
      );
      if (res.devVerificationToken) {
        setDevVerifyToken(res.devVerificationToken);
        setVerifyToken(res.devVerificationToken);
      }
      toast(res.message, 'info');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token: verifyToken }),
      });
      const me = await apiFetch<User>('/auth/me');
      setUser(me);
      setDevVerifyToken(null);
      setVerifyToken('');
      toast('Email verified!', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirm('Permanently delete your TUNIFY account, playlists, and listening history?')) {
      return;
    }
    try {
      await apiFetch('/users/me', {
        method: 'DELETE',
        body: JSON.stringify({ password: deletePassword }),
      });
      clearAuth();
      queryClient.clear();
      toast('Account deleted', 'info');
      router.push('/');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const toggleGenre = (id: string) => {
    setFavoriteGenreIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  return (
    <AppShell>
      <RequireAuth>
        {user && (
          <div className="max-w-3xl space-y-6">
            <h1 className="text-2xl sm:text-3xl font-bold text-[#F7F4FF]">Account & Settings</h1>

            {/* Email Verification */}
            <div className="rounded-2xl bg-[#171020] border border-white/[0.07] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#F7F4FF] flex items-center gap-2">
                  <MailCheck className="w-4 h-4 text-[#A855F7]" /> Email Verification
                </h2>
                {user.emailVerified ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-300 text-xs font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Verified ({user.email})
                  </span>
                ) : (
                  <button
                    onClick={handleRequestVerification}
                    className="px-4 py-2 rounded-xl bg-[#7C3AED] text-[#F7F4FF] text-xs font-semibold"
                  >
                    Generate Verification Token
                  </button>
                )}
              </div>

              {!user.emailVerified && (
                <>
                  {devVerifyToken && (
                    <p className="text-xs text-[#D8B4FE] bg-[#7C3AED]/10 border border-[#A855F7]/25 rounded-xl p-3 break-all">
                      <strong>Dev Verification Token:</strong> {devVerifyToken}
                    </p>
                  )}
                  <form onSubmit={handleVerifyEmail} className="flex flex-col sm:flex-row gap-2">
                    <input
                      value={verifyToken}
                      onChange={(e) => setVerifyToken(e.target.value)}
                      placeholder="Paste verification token..."
                      required
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2.5 rounded-xl bg-[#1E162A] hover:bg-white/10 border border-white/10 text-xs font-semibold text-white"
                    >
                      Verify Email
                    </button>
                  </form>
                </>
              )}
            </div>

            {/* Profile & Avatar */}
            <form
              onSubmit={handleSaveProfile}
              className="rounded-2xl bg-[#171020] border border-white/[0.07] p-5 sm:p-6 space-y-4"
            >
              <h2 className="text-lg font-semibold text-[#F7F4FF]">Profile & Identity</h2>

              <div className="flex items-center gap-4">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden bg-gradient-to-br from-[#A855F7] to-[#6D28D9] flex items-center justify-center text-2xl font-bold text-[#090710] shrink-0">
                  {user.profile?.avatarUrl ? (
                    <img src={user.profile.avatarUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    (user.profile?.displayName || user.email).slice(0, 1).toUpperCase()
                  )}
                </div>
                <label className="px-4 py-2.5 rounded-xl bg-[#1E162A] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#F7F4FF] cursor-pointer inline-flex items-center gap-2 transition">
                  <Upload className="w-3.5 h-3.5 text-[#A855F7]" /> Upload Avatar
                  <input type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#A196B5] mb-1">Display Name</label>
                  <input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A196B5] mb-1">Username</label>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#A196B5] mb-1">Bio</label>
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  rows={3}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-[#A196B5] mb-1">Country</label>
                <input
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="US, UK, CA..."
                  className="w-full sm:w-48 px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-sm text-white"
                />
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-xs font-semibold inline-flex items-center gap-2 transition"
              >
                <Save className="w-3.5 h-3.5" /> Save Profile
              </button>
            </form>

            {/* Playback & Taste Preferences */}
            <form
              onSubmit={handleSavePrefs}
              className="rounded-2xl bg-[#171020] border border-white/[0.07] p-5 sm:p-6 space-y-5"
            >
              <h2 className="text-lg font-semibold text-[#F7F4FF] flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#A855F7]" /> Playback & Recommendation Preferences
              </h2>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#A196B5] mb-1">Streaming Audio Quality</label>
                  <select
                    value={audioQuality}
                    onChange={(e) => setAudioQuality(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-sm text-white"
                  >
                    <option value="standard">Standard (128 kbps)</option>
                    <option value="high">High (320 kbps / VBR)</option>
                    <option value="lossless">Lossless (Original where available)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#A196B5] mb-1">
                    Crossfade ({crossfadeSeconds}s)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    value={crossfadeSeconds}
                    onChange={(e) => setCrossfadeSeconds(parseInt(e.target.value, 10))}
                    className="sonora-range w-full mt-3"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-5 text-xs text-[#F7F4FF]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoplay}
                    onChange={(e) => setAutoplay(e.target.checked)}
                  />
                  Autoplay similar tracks
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={explicitFilter}
                    onChange={(e) => setExplicitFilter(e.target.checked)}
                  />
                  Filter explicit content
                </label>
              </div>

              <div>
                <label className="block text-xs text-[#A196B5] mb-2">Favorite Genres</label>
                <div className="flex flex-wrap gap-2">
                  {genres?.map((g) => {
                    const selected = favoriteGenreIds.includes(g.id);
                    return (
                      <button
                        type="button"
                        key={g.id}
                        onClick={() => toggleGenre(g.id)}
                        className={`px-3.5 py-2 rounded-full text-xs font-medium border transition ${
                          selected
                            ? 'bg-[#7C3AED]/20 border-[#A855F7] text-[#F7F4FF]'
                            : 'bg-[#090710] border-white/10 text-[#A196B5] hover:text-white'
                        }`}
                      >
                        {g.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-xs font-semibold inline-flex items-center gap-2 transition"
              >
                <Save className="w-3.5 h-3.5" /> Save Preferences
              </button>
            </form>

            {/* Change Password */}
            <form
              onSubmit={handlePasswordChange}
              className="rounded-2xl bg-[#171020] border border-white/[0.07] p-5 sm:p-6 space-y-4"
            >
              <h2 className="text-lg font-semibold text-[#F7F4FF] flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#A855F7]" /> Change Password
              </h2>
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                  className="px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-sm text-white"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 8 chars)"
                  className="px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-sm text-white"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-[#1E162A] hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#F7F4FF]"
              >
                Update Password
              </button>
            </form>

            {/* Active Session Management */}
            <div className="rounded-2xl bg-[#171020] border border-white/[0.07] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-[#F7F4FF] flex items-center gap-2">
                  <MonitorSmartphone className="w-4 h-4 text-[#A855F7]" /> Active Sessions
                </h2>
                <button
                  onClick={async () => {
                    await apiFetch('/auth/sessions', { method: 'DELETE' });
                    queryClient.invalidateQueries({ queryKey: ['auth-sessions'] });
                    toast('Signed out of all other sessions', 'success');
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-[#A196B5] hover:text-white flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" /> Sign Out Other Devices
                </button>
              </div>
              <div className="space-y-2">
                {sessions?.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#1E162A] text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[#F7F4FF] font-medium truncate">
                        {s.userAgent}{' '}
                        {s.isCurrent && (
                          <span className="ml-1.5 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px]">
                            Current
                          </span>
                        )}
                      </p>
                      <p className="text-[#A196B5] mt-0.5">
                        IP: {s.ipAddress} • Started {formatRelativeDate(s.createdAt)}
                      </p>
                    </div>
                    {!s.isCurrent && (
                      <button
                        onClick={async () => {
                          await apiFetch(`/auth/sessions/${s.id}`, { method: 'DELETE' });
                          queryClient.invalidateQueries({ queryKey: ['auth-sessions'] });
                          toast('Session revoked', 'info');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Danger Zone: Account Deletion */}
            <form
              onSubmit={handleDeleteAccount}
              className="rounded-2xl bg-rose-950/20 border border-rose-500/25 p-5 sm:p-6 space-y-3"
            >
              <h2 className="text-base font-semibold text-rose-300 flex items-center gap-2">
                <Trash2 className="w-4 h-4" /> Delete Account
              </h2>
              <p className="text-xs text-[#A196B5]">
                Permanently remove your account, personal playlists, likes, and listening history.
                This cannot be undone.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="password"
                  required
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="Enter password to confirm"
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#090710] border border-rose-500/30 text-xs text-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-xs font-semibold"
                >
                  Delete Account Permanently
                </button>
              </div>
            </form>
          </div>
        )}
      </RequireAuth>
    </AppShell>
  );
}
