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
  Globe,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { apiFetch } from '@/lib/api';
import { UI_LABELS } from '@/lib/error-handler';
import { useAuthStore } from '@/store/auth-store';
import { useLocaleStore, type AppLocale } from '@/store/locale-store';
import { useToast } from '@/components/providers/ToastProvider';
import { formatRelativeDate } from '@/lib/format';
import type { User, UserPreference } from '@/types';

const GENRE_OPTIONS = [
  'Pop',
  'Hip-Hop',
  'Rap',
  'R&B',
  'Indie',
  'Alternative',
  'Rock',
  'Electronic',
  'Jazz',
  'Classical',
  'Soul',
  'Lo-fi',
  'K-pop',
  'J-pop',
  'Kyrgyz Pop',
  'Kyrgyz Rap',
  'Kyrgyz Folk',
  'Kazakh Pop',
  'Kazakh Indie',
  'Uzbek Music',
  'Turkish Music',
];

const LANG_OPTIONS = [
  { code: 'ky', label: 'Kyrgyz' },
  { code: 'kk', label: 'Kazakh' },
  { code: 'ru', label: 'Russian' },
  { code: 'en', label: 'English' },
  { code: 'uz', label: 'Uzbek' },
  { code: 'tr', label: 'Turkish' },
  { code: 'ko', label: 'Korean' },
  { code: 'ja', label: 'Japanese' },
];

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
  const { locale, setLocale } = useLocaleStore();
  const labels = UI_LABELS[locale] || UI_LABELS.ru;
  const { toast, notifyError } = useToast();
  const queryClient = useQueryClient();

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [country, setCountry] = useState('KG');

  const [countryCode, setCountryCode] = useState('KG');
  const [preferredLanguages, setPreferredLanguages] = useState<string[]>(['ky', 'ru', 'en']);
  const [explicitFilter, setExplicitFilter] = useState(false);
  const [autoplay, setAutoplay] = useState(true);
  const [favoriteGenres, setFavoriteGenres] = useState<string[]>([]);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [verifyToken, setVerifyToken] = useState('');
  const [devVerifyToken, setDevVerifyToken] = useState<string | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [loggingOutAll, setLoggingOutAll] = useState(false);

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
      setCountryCode(prefs.countryCode || 'KG');
      setPreferredLanguages(prefs.preferredLanguages || ['en', 'ru', 'ky']);
      setExplicitFilter(prefs.explicitFilter);
      setAutoplay(prefs.autoplay);
      setFavoriteGenres(prefs.favoriteGenres || []);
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
      notifyError(err, 'profile');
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
      notifyError(err, 'image_upload');
    }
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/users/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify({
          countryCode,
          preferredLanguages,
          explicitFilter,
          autoplay,
          favoriteGenres,
        }),
      });
      queryClient.invalidateQueries({ queryKey: ['user-preferences'] });
      queryClient.invalidateQueries({ queryKey: ['taste-profile'] });
      toast('Discovery & Smart Shuffle preferences saved!', 'success');
    } catch (err) {
      notifyError(err, 'settings');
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
      notifyError(err, 'auth_login');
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
      notifyError(err, 'settings');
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
      notifyError(err, 'settings');
    }
  };

  const handleSignOutCurrent = async () => {
    await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({}) }).catch(() => {});
    clearAuth();
    queryClient.clear();
    toast(labels.signedOut, 'info');
    router.replace('/login');
  };

  const handleSignOutAllDevices = async () => {
    if (loggingOutAll) return;
    setLoggingOutAll(true);
    try {
      await apiFetch('/auth/logout-all', { method: 'POST' });
      clearAuth();
      queryClient.clear();
      toast(labels.signedOutAll, 'info');
      router.replace('/login');
    } catch (err) {
      notifyError(err, 'auth_session');
    } finally {
      setLoggingOutAll(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmingDelete) {
      setConfirmingDelete(true);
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
      notifyError(err, 'settings');
      setConfirmingDelete(false);
    }
  };

  const toggleItem = (list: string[], val: string, setter: (v: string[]) => void) => {
    setter(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  };

  return (
    <AppShell>
      <RequireAuth>
        {user && (
          <div className="max-w-3xl space-y-6">
            <h1 className="text-2xl sm:text-3xl font-bold text-[#F7F4FF] tracking-tight">
              Settings
            </h1>

            {/* Interface Language */}
            <div className="rounded-2xl bg-white/[0.025] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-[#F7F4FF]">Language</h2>
                <p className="text-xs text-[#A196B5] mt-0.5">
                  Русский, English, or Кыргызча for notifications and messages.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {([
                  { code: 'ru', label: 'Русский' },
                  { code: 'en', label: 'English' },
                  { code: 'ky', label: 'Кыргызча' },
                ] as Array<{ code: AppLocale; label: string }>).map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setLocale(item.code)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-medium leading-none transition ${
                      locale === item.code
                        ? 'bg-[#7C3AED] text-white tunify-btn-glow'
                        : 'bg-white/[0.045] text-[#A196B5] hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Email Verification */}
            <div className="rounded-2xl bg-white/[0.025] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#F7F4FF]">Email Verification</h2>
                {user.emailVerified ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-300 text-xs font-medium leading-none max-w-full">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Verified ({user.email})</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleRequestVerification}
                    className="px-4 py-2 rounded-xl bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-xs font-semibold leading-none tunify-btn-glow transition"
                  >
                    Generate Verification Token
                  </button>
                )}
              </div>

              {!user.emailVerified && (
                <>
                  {devVerifyToken && (
                    <p className="text-xs text-[#D8B4FE] bg-[#7C3AED]/12 rounded-xl p-3 break-all">
                      <strong>Dev Verification Token:</strong> {devVerifyToken}
                    </p>
                  )}
                  <form onSubmit={handleVerifyEmail} className="flex flex-col sm:flex-row gap-2">
                    <input
                      value={verifyToken}
                      onChange={(e) => setVerifyToken(e.target.value)}
                      placeholder="Paste verification token..."
                      required
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-white/[0.04] text-xs text-white focus:outline-none focus:ring-1 focus:ring-[#A855F7]/50"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] text-xs font-semibold text-white transition"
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
              className="rounded-2xl bg-white/[0.025] p-4 sm:p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-[#F7F4FF]">Profile</h2>
              <div className="flex flex-wrap items-center gap-3.5 sm:gap-4">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden bg-gradient-to-br from-[#7C3AED] to-[#A855F7] flex items-center justify-center text-2xl font-bold text-white shrink-0 tunify-glow">
                  {user.profile?.avatarUrl ? (
                    <img src={user.profile.avatarUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    (user.profile?.displayName || user.email).slice(0, 1).toUpperCase()
                  )}
                </div>
                <label className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium leading-none text-[#F7F4FF] cursor-pointer inline-flex items-center gap-2 transition">
                  <Upload className="w-3.5 h-3.5 text-[#A855F7] shrink-0" />
                  <span>Upload Avatar</span>
                  <input type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#A196B5] mb-1">Display Name</label>
                  <input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#A855F7]/50"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A196B5] mb-1">Username</label>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#A855F7]/50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#A196B5] mb-1">Bio</label>
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  rows={3}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#A855F7]/50"
                />
              </div>

              <div>
                <label className="block text-xs text-[#A196B5] mb-1">Country</label>
                <input
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="KG, KZ, US..."
                  className="w-full sm:w-48 px-3.5 py-2.5 rounded-xl bg-white/[0.04] text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#A855F7]/50"
                />
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-xs font-semibold leading-none inline-flex items-center gap-2 tunify-btn-glow transition"
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span>Save Profile</span>
              </button>
            </form>

            {/* Discovery & Taste Preferences */}
            <form
              onSubmit={handleSavePrefs}
              className="rounded-2xl bg-white/[0.025] p-5 sm:p-6 space-y-5"
            >
              <h2 className="text-base font-semibold text-[#F7F4FF]">
                Discovery &amp; Smart Shuffle
              </h2>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#A196B5] mb-1">Primary Region</label>
                  <select
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] text-sm text-white focus:outline-none"
                  >
                    <option value="KG" className="bg-[#171020]">Kyrgyzstan (KG)</option>
                    <option value="KZ" className="bg-[#171020]">Kazakhstan (KZ)</option>
                    <option value="UZ" className="bg-[#171020]">Uzbekistan (UZ)</option>
                    <option value="RU" className="bg-[#171020]">Russia (RU)</option>
                    <option value="US" className="bg-[#171020]">United States (US)</option>
                    <option value="GB" className="bg-[#171020]">United Kingdom (GB)</option>
                    <option value="KR" className="bg-[#171020]">South Korea (KR)</option>
                    <option value="JP" className="bg-[#171020]">Japan (JP)</option>
                    <option value="TR" className="bg-[#171020]">Turkey (TR)</option>
                  </select>
                </div>

                <div className="flex flex-col justify-end gap-2 text-xs text-[#F7F4FF]">
                  <label className="flex items-center gap-2 cursor-pointer leading-none">
                    <input
                      type="checkbox"
                      checked={autoplay}
                      onChange={(e) => setAutoplay(e.target.checked)}
                      className="accent-[#7C3AED]"
                    />
                    <span>Auto-continue Smart Shuffle queue</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer leading-none">
                    <input
                      type="checkbox"
                      checked={explicitFilter}
                      onChange={(e) => setExplicitFilter(e.target.checked)}
                      className="accent-[#7C3AED]"
                    />
                    <span>Filter explicit content</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#A196B5] mb-2">Preferred Music Languages</label>
                <div className="flex flex-wrap gap-2">
                  {LANG_OPTIONS.map((l) => {
                    const selected = preferredLanguages.includes(l.code);
                    return (
                      <button
                        type="button"
                        key={l.code}
                        onClick={() => toggleItem(preferredLanguages, l.code, setPreferredLanguages)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-medium leading-none transition ${
                          selected
                            ? 'bg-[#7C3AED] text-[#F7F4FF]'
                            : 'bg-white/[0.045] text-[#A196B5] hover:text-white'
                        }`}
                      >
                        {l.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#A196B5] mb-2">Favorite Genres &amp; Scenes</label>
                <div className="flex flex-wrap gap-2">
                  {GENRE_OPTIONS.map((g) => {
                    const selected = favoriteGenres.includes(g);
                    return (
                      <button
                        type="button"
                        key={g}
                        onClick={() => toggleItem(favoriteGenres, g, setFavoriteGenres)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-medium leading-none transition ${
                          selected
                            ? 'bg-[#7C3AED] text-[#F7F4FF]'
                            : 'bg-white/[0.045] text-[#A196B5] hover:text-white'
                        }`}
                      >
                        {g}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-xs font-semibold leading-none inline-flex items-center gap-2 tunify-btn-glow transition"
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span>Save Preferences</span>
              </button>
            </form>

            {/* Change Password */}
            <form
              onSubmit={handlePasswordChange}
              className="rounded-2xl bg-white/[0.025] p-5 sm:p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-[#F7F4FF]">Change Password</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                  className="px-3.5 py-2.5 rounded-xl bg-white/[0.04] text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#A855F7]/50"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 8 chars)"
                  className="px-3.5 py-2.5 rounded-xl bg-white/[0.04] text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#A855F7]/50"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] text-xs font-semibold leading-none text-[#F7F4FF] transition"
              >
                Update Password
              </button>
            </form>

            {/* Active Sessions */}
            <div className="rounded-2xl bg-white/[0.025] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#F7F4FF]">Active Sessions</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSignOutCurrent}
                    className="px-3.5 py-2 rounded-full bg-white/[0.055] hover:bg-white/[0.1] text-xs leading-none text-[#F7F4FF] inline-flex items-center gap-1.5 transition"
                  >
                    <LogOut className="w-3.5 h-3.5 shrink-0" />
                    <span>{labels.signOutCurrent}</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await apiFetch('/auth/sessions', { method: 'DELETE' });
                        queryClient.invalidateQueries({ queryKey: ['auth-sessions'] });
                        toast('Signed out of all other sessions', 'success');
                      } catch (err) {
                        notifyError(err, 'auth_session');
                      }
                    }}
                    className="px-3.5 py-2 rounded-full bg-white/[0.055] hover:bg-white/[0.1] text-xs leading-none text-[#A196B5] hover:text-white inline-flex items-center transition"
                  >
                    Sign Out Other Devices
                  </button>
                  <button
                    type="button"
                    disabled={loggingOutAll}
                    onClick={handleSignOutAllDevices}
                    className="px-3.5 py-2 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-xs font-semibold leading-none text-rose-200 inline-flex items-center gap-1.5 disabled:opacity-50 transition"
                  >
                    <LogOut className="w-3.5 h-3.5 shrink-0" />
                    <span>{labels.signOutAll}</span>
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                {sessions?.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-white/[0.03] text-xs"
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
                        IP: {s.ipAddress} · Started {formatRelativeDate(s.createdAt)}
                      </p>
                    </div>
                    {!s.isCurrent && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(`/auth/sessions/${s.id}`, { method: 'DELETE' });
                            queryClient.invalidateQueries({ queryKey: ['auth-sessions'] });
                            toast('Session revoked', 'info');
                          } catch (err) {
                            notifyError(err, 'auth_session');
                          }
                        }}
                        className="px-3 py-1.5 rounded-full bg-rose-500/12 text-rose-300 hover:bg-rose-500/22 leading-none transition"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Delete Account */}
            <form
              onSubmit={handleDeleteAccount}
              className="rounded-2xl bg-rose-500/[0.07] p-5 sm:p-6 space-y-3"
            >
              <h2 className="text-base font-semibold text-rose-300">Delete Account</h2>
              <p className="text-xs text-[#A196B5]">
                Permanently remove your account, personal playlists, favorites, and listening history.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="password"
                  required
                  value={deletePassword}
                  onChange={(e) => {
                    setDeletePassword(e.target.value);
                    if (confirmingDelete) setConfirmingDelete(false);
                  }}
                  placeholder="Enter password to confirm"
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-white/[0.04] text-xs text-white focus:outline-none focus:ring-1 focus:ring-rose-500/50"
                />
                {confirmingDelete ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="px-4 py-2.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold leading-none"
                    >
                      Confirm Deletion
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(false)}
                      className="px-3.5 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] text-xs leading-none text-[#A196B5]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="submit"
                    className="px-4 py-2.5 rounded-full bg-rose-500/18 hover:bg-rose-500/28 text-rose-200 text-xs font-semibold leading-none transition"
                  >
                    Delete Account
                  </button>
                )}
              </div>
            </form>
          </div>
        )}
      </RequireAuth>
    </AppShell>
  );
}
