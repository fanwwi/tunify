'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Home,
  Compass,
  Search,
  Library,
  Heart,
  BarChart3,
  Flame,
  Shuffle,
  ShieldCheck,
  Settings,
  User as UserIcon,
  Plus,
  LogOut,
  ListMusic,
  Download,
} from 'lucide-react';
import { useAuthStore } from '@/store/auth-store';
import { useLocaleStore, type AppLocale } from '@/store/locale-store';
import { usePlayerStore } from '@/store/player-store';
import { apiFetch } from '@/lib/api';
import { UI_LABELS } from '@/lib/error-handler';
import { PlayerBar } from '@/components/player/PlayerBar';
import { QueueDrawer } from '@/components/player/QueueDrawer';
import { useToast } from '@/components/providers/ToastProvider';
import { TunifyWordmark } from '@/components/brand/TunifyBrand';
import type { PlaylistSummary } from '@/types';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, clearAuth } = useAuthStore();
  const { locale, setLocale } = useLocaleStore();
  const labels = UI_LABELS[locale] || UI_LABELS.ru;
  const { queueOpen, currentSong } = usePlayerStore();
  const { toast, notifyError } = useToast();
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [canInstallPwa, setCanInstallPwa] = useState(false);

  useEffect(() => {
    const check = () => setCanInstallPwa(Boolean(window.__SONORA_INSTALL_PROMPT__));
    check();
    window.addEventListener('sonora-install-available', check);
    return () => window.removeEventListener('sonora-install-available', check);
  }, []);

  const handleInstallPwa = async () => {
    const prompt = window.__SONORA_INSTALL_PROMPT__;
    if (!prompt) return;
    await prompt.prompt();
    const res = await prompt.userChoice;
    if (res.outcome === 'accepted') {
      toast('TUNIFY app installed!', 'success');
      window.__SONORA_INSTALL_PROMPT__ = null;
      setCanInstallPwa(false);
    }
  };

  const { data: libraryData } = useQuery({
    queryKey: ['sidebar-library', user?.id],
    queryFn: () => apiFetch<{ ownPlaylists: PlaylistSummary[] }>('/library'),
    enabled: Boolean(user),
  });

  const handleCreateQuickPlaylist = async () => {
    if (!user) {
      router.push('/login');
      return;
    }
    setCreatingPlaylist(true);
    try {
      const created = await apiFetch<PlaylistSummary>('/playlists', {
        method: 'POST',
        body: JSON.stringify({
          title: `My Playlist #${(libraryData?.ownPlaylists?.length || 0) + 1}`,
          isPublic: true,
        }),
      });
      queryClient.invalidateQueries({ queryKey: ['sidebar-library'] });
      queryClient.invalidateQueries({ queryKey: ['library'] });
      toast('Playlist created', 'success');
      router.push(`/playlists/${created.id}`);
    } catch (err) {
      notifyError(err, 'playlist_create');
    } finally {
      setCreatingPlaylist(false);
    }
  };

  const handleLogout = async () => {
    await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({}) }).catch(() => {});
    clearAuth();
    queryClient.clear();
    toast(labels.signedOut, 'info');
    router.push('/');
  };

  const navPrimary = [
    { href: '/home', label: 'Home', icon: Home },
    { href: '/smart-shuffle', label: 'Smart Shuffle', icon: Shuffle },
    { href: '/popular', label: 'Popular', icon: Flame },
    { href: '/explore', label: 'Explore', icon: Compass },
    { href: '/search', label: 'Search', icon: Search },
  ];

  const navLibrary = [
    { href: '/library', label: 'Library', icon: Library },
    { href: '/liked', label: 'Favorites', icon: Heart },
    { href: '/history', label: 'History', icon: BarChart3 },
  ];

  return (
    <div className="min-h-screen bg-[#090710] text-[#F7F4FF] flex w-full max-w-full overflow-x-hidden relative">
      {/* Soft Neon Violet Ambient Glow */}
      <div
        className="pointer-events-none fixed -top-28 left-1/3 w-[680px] h-[360px] rounded-full opacity-[0.14] blur-[140px] z-0"
        style={{ background: 'radial-gradient(circle, #7C3AED 0%, #A855F7 42%, transparent 72%)' }}
      />
      <div
        className="pointer-events-none fixed bottom-0 right-1/4 w-[480px] h-[240px] rounded-full opacity-[0.07] blur-[130px] z-0"
        style={{ background: 'radial-gradient(circle, #A855F7 0%, transparent 72%)' }}
      />

      {/* Minimalist Left Sidebar */}
      <aside className="hidden md:flex fixed top-0 left-0 bottom-20 w-60 bg-[#0F0A18]/90 backdrop-blur-2xl flex-col z-30">
        <div className="px-5 pt-6 pb-6">
          <Link href="/home" className="inline-flex items-center">
            <TunifyWordmark size="md" />
          </Link>
        </div>

        <nav className="px-3 space-y-0.5">
          {navPrimary.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-medium leading-none transition ${
                  active
                    ? 'bg-[#7C3AED]/20 text-[#F7F4FF] shadow-[0_0_24px_-8px_rgba(168,85,247,0.75)]'
                    : 'text-[#A196B5] hover:text-[#F7F4FF] hover:bg-white/[0.04]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#A855F7]' : ''}`} />
                <span className="leading-none">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-6 px-3">
          <p className="px-3.5 mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#A196B5]/50">
            Personal
          </p>
          <div className="space-y-0.5">
            {navLibrary.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-medium leading-none transition ${
                    active
                      ? 'bg-[#7C3AED]/20 text-[#F7F4FF] shadow-[0_0_24px_-8px_rgba(168,85,247,0.75)]'
                      : 'text-[#A196B5] hover:text-[#F7F4FF] hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#A855F7]' : ''}`} />
                  <span className="leading-none">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>

        <div className="mt-6 px-3 flex-1 overflow-y-auto">
          <div className="flex items-center justify-between px-3.5 mb-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#A196B5]/50">
              Playlists
            </span>
            <button
              type="button"
              onClick={handleCreateQuickPlaylist}
              disabled={creatingPlaylist}
              title="Create playlist"
              className="p-1 rounded-md text-[#A196B5] hover:text-[#D8B4FE] hover:bg-white/[0.05] transition inline-flex items-center justify-center"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-0.5">
            {libraryData?.ownPlaylists?.map((pl) => (
              <Link
                key={pl.id}
                href={`/playlists/${pl.id}`}
                className={`flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs leading-none transition ${
                  pathname === `/playlists/${pl.id}`
                    ? 'text-[#F7F4FF] bg-white/[0.06]'
                    : 'text-[#A196B5] hover:text-[#F7F4FF] hover:bg-white/[0.03]'
                }`}
              >
                <ListMusic className="w-3.5 h-3.5 shrink-0 opacity-60" />
                <span className="truncate leading-normal">{pl.title}</span>
              </Link>
            ))}
          </div>
        </div>

        <div className="p-3 space-y-1">
          {canInstallPwa && (
            <button
              type="button"
              onClick={handleInstallPwa}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-medium leading-none text-[#D8B4FE] bg-[#7C3AED]/15 hover:bg-[#7C3AED]/25 transition"
            >
              <Download className="w-3.5 h-3.5 text-[#A855F7] shrink-0" />
              <span>Install App</span>
            </button>
          )}
          {user?.role === 'ADMIN' && (
            <Link
              href="/admin"
              className={`flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-medium leading-none transition ${
                pathname === '/admin'
                  ? 'bg-[#7C3AED]/20 text-[#D8B4FE]'
                  : 'text-amber-300/90 hover:text-amber-200 hover:bg-amber-500/10'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Admin</span>
            </Link>
          )}
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div
        className={`relative z-10 flex-1 flex flex-col min-w-0 w-full md:pl-60 transition-all duration-300 ${
          queueOpen
            ? 'lg:pr-96'
            : currentSong
              ? 'lg:pr-[248px]'
              : ''
        }`}
      >
        {/* Minimalist Top Bar */}
        <header className="sticky top-0 z-20 h-14 sm:h-16 px-2.5 sm:px-6 md:px-10 flex items-center justify-between gap-1.5 sm:gap-3 bg-[#090710]/80 backdrop-blur-xl pt-safe min-w-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <Link href="/home" className="md:hidden shrink-0 inline-flex items-center">
              <TunifyWordmark size="sm" />
            </Link>

            <button
              type="button"
              onClick={() => router.push('/search')}
              className="hidden sm:inline-flex items-center gap-2.5 w-52 md:w-72 lg:w-96 px-4 py-2.5 rounded-full bg-white/[0.04] hover:bg-white/[0.07] text-xs text-[#A196B5] transition text-left leading-none"
            >
              <Search className="w-3.5 h-3.5 text-[#A855F7] shrink-0" />
              <span className="truncate leading-normal">Search songs, artists, videos...</span>
            </button>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <select
              aria-label="Language"
              value={locale}
              onChange={(e) => setLocale(e.target.value as AppLocale)}
              className="rounded-full bg-white/[0.04] hover:bg-white/[0.07] px-1.5 min-[360px]:px-2.5 sm:px-3 py-1.5 text-[10px] sm:text-[11px] font-semibold text-[#D8B4FE] focus:outline-none cursor-pointer transition"
            >
              <option value="ru" className="bg-[#171020]">RU</option>
              <option value="en" className="bg-[#171020]">EN</option>
              <option value="ky" className="bg-[#171020]">KY</option>
            </select>

            <Link
              href="/smart-shuffle"
              className="hidden min-[380px]:inline-flex md:hidden p-1.5 sm:p-2 rounded-full text-[#D8B4FE] bg-[#7C3AED]/20 items-center justify-center shrink-0"
              title="Smart Shuffle"
            >
              <Shuffle className="w-4 h-4" />
            </Link>
            <Link
              href="/popular"
              className="hidden min-[430px]:inline-flex md:hidden p-2 rounded-full text-[#A196B5] hover:text-[#D8B4FE] items-center justify-center shrink-0"
              title="Popular"
            >
              <Flame className="w-4 h-4" />
            </Link>

            {user ? (
              <>
                {user.role === 'ADMIN' && (
                  <Link
                    href="/admin"
                    className={`md:hidden p-1.5 sm:p-2 rounded-full transition inline-flex items-center justify-center shrink-0 ${
                      pathname === '/admin'
                        ? 'bg-[#7C3AED]/20 text-[#D8B4FE]'
                        : 'text-amber-300/90 hover:text-amber-200 hover:bg-amber-500/10'
                    }`}
                    title="Admin"
                  >
                    <ShieldCheck className="w-4 h-4" />
                  </Link>
                )}
                <Link
                  href="/settings"
                  className="p-1.5 sm:p-2 rounded-full text-[#A196B5] hover:text-[#F7F4FF] hover:bg-white/[0.05] transition inline-flex items-center justify-center shrink-0"
                  title="Settings"
                >
                  <Settings className="w-4 h-4" />
                </Link>
                <Link
                  href="/profile"
                  className="inline-flex items-center gap-2 p-0.5 sm:pl-1 sm:pr-2.5 sm:py-1 rounded-full bg-white/[0.04] hover:bg-white/[0.08] transition shrink-0"
                >
                  <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#7C3AED] to-[#A855F7] overflow-hidden flex items-center justify-center text-xs font-bold text-[#F7F4FF] shrink-0">
                    {user.profile?.avatarUrl ? (
                      <img src={user.profile.avatarUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      (user.profile?.displayName || user.email).slice(0, 1).toUpperCase()
                    )}
                  </div>
                  <span className="hidden sm:inline text-xs font-medium text-[#F7F4FF] max-w-[110px] truncate leading-none">
                    {user.profile?.displayName || user.email}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Sign out"
                  className="hidden sm:inline-flex items-center justify-center p-2 rounded-full text-[#A196B5] hover:text-rose-400 hover:bg-white/[0.05] transition"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="px-2 min-[360px]:px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-full text-[11px] sm:text-xs font-medium text-[#D8B4FE] hover:text-white transition leading-none inline-flex items-center whitespace-nowrap"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  className="px-2.5 min-[360px]:px-3 sm:px-4 py-1.5 sm:py-2 rounded-full text-[11px] sm:text-xs font-semibold bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] transition tunify-btn-glow leading-none inline-flex items-center whitespace-nowrap"
                >
                  Sign Up
                </Link>
              </>
            )}
          </div>
        </header>

        {/* Main Content */}
        <main
          className={`flex-1 px-2.5 min-[360px]:px-4 sm:px-6 md:px-10 pt-3 sm:pt-5 md:pt-6 ${
            currentSong ? 'pb-60 md:pb-32' : 'pb-24 md:pb-28'
          } max-w-[1480px] w-full mx-auto min-w-0 overflow-x-clip`}
        >
          {children}
        </main>
      </div>

      {/* Right Queue Drawer */}
      <QueueDrawer />

      {/* Persistent Global YouTube Player & Music Bar */}
      <PlayerBar />

      {/* Mobile Bottom Navigation Bar (5 equal flex items — fits cleanly down to 300px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#090710]/95 backdrop-blur-2xl pb-safe"
      >
        <div className="h-[58px] flex items-center justify-between px-1">
          {[
            { href: '/home', label: 'Home', icon: Home },
            { href: '/search', label: 'Search', icon: Search },
            { href: '/explore', label: 'Explore', icon: Compass },
            { href: '/library', label: 'Library', icon: Library },
            { href: user ? '/profile' : '/login', label: user ? 'Profile' : 'Sign In', icon: UserIcon },
          ].map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href === '/library' && (pathname === '/liked' || pathname === '/history'));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center gap-1 min-h-[44px] px-0.5 text-[10px] font-medium leading-none transition ${
                  active ? 'text-[#D8B4FE]' : 'text-[#A196B5]'
                }`}
              >
                <Icon className={`w-4 h-4 min-[360px]:w-5 min-[360px]:h-5 shrink-0 ${active ? 'text-[#A855F7] stroke-[2.2]' : ''}`} />
                <span className="truncate max-w-full">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
