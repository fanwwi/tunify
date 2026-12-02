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
  Radio,
  Mic2,
  ShieldCheck,
  Settings,
  User as UserIcon,
  Plus,
  LogOut,
  Disc3,
  ListMusic,
  Download,
} from 'lucide-react';
import { useAuthStore } from '@/store/auth-store';
import { usePlayerStore } from '@/store/player-store';
import { apiFetch } from '@/lib/api';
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
  const { queueOpen, lyricsOpen, currentTrack } = usePlayerStore();
  const { toast } = useToast();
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
    } catch {
      toast('Failed to create playlist', 'error');
    } finally {
      setCreatingPlaylist(false);
    }
  };

  const handleLogout = async () => {
    await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({}) }).catch(() => {});
    clearAuth();
    queryClient.clear();
    toast('Signed out of TUNIFY', 'info');
    router.push('/');
  };

  const navPrimary = [
    { href: '/home', label: 'Home', icon: Home },
    { href: '/full-songs', label: 'Full Songs', icon: Disc3 },
    { href: '/explore', label: 'Explore', icon: Compass },
    { href: '/search', label: 'Search', icon: Search },
    { href: '/rooms', label: 'Listening Rooms', icon: Radio },
  ];

  const navLibrary = [
    { href: '/library', label: 'Your Library', icon: Library },
    { href: '/liked', label: 'Liked Songs', icon: Heart },
    { href: '/history', label: 'History & Stats', icon: BarChart3 },
  ];

  return (
    <div className="min-h-screen bg-[#090710] text-[#F7F4FF] flex w-full max-w-full overflow-x-hidden relative">
      {/* Subtle Controlled Ambient Violet Lighting */}
      <div
        className="pointer-events-none fixed top-0 left-1/4 w-[520px] h-[320px] rounded-full opacity-[0.07] blur-[120px] z-0"
        style={{ background: 'radial-gradient(circle, #7C3AED 0%, transparent 72%)' }}
      />

      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex fixed top-0 left-0 bottom-20 w-64 bg-[#171020] border-r border-white/[0.06] flex-col z-30">
        <div className="px-5 pt-6 pb-5">
          <Link href="/home" className="inline-block">
            <TunifyWordmark size="md" showSlogan />
          </Link>
        </div>

        <nav className="px-3 space-y-1">
          {navPrimary.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                  active
                    ? 'bg-[#7C3AED]/20 text-[#D8B4FE] shadow-[inset_2px_0_0_0_#A855F7]'
                    : 'text-[#A196B5] hover:text-[#F7F4FF] hover:bg-white/[0.04]'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-[#A855F7]' : ''}`} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-5 px-3">
          <p className="px-3.5 mb-2 text-[11px] font-semibold uppercase tracking-widest text-[#A196B5]/60">
            Personal
          </p>
          <div className="space-y-1">
            {navLibrary.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium transition ${
                    active
                      ? 'bg-[#7C3AED]/20 text-[#D8B4FE]'
                      : 'text-[#A196B5] hover:text-[#F7F4FF] hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-[#A855F7]' : ''}`} />
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>

        <div className="mt-5 px-3 flex-1 overflow-y-auto">
          <div className="flex items-center justify-between px-3.5 mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-[#A196B5]/60">
              Playlists
            </span>
            <button
              onClick={handleCreateQuickPlaylist}
              disabled={creatingPlaylist}
              title="Create playlist"
              className="p-1 rounded-md text-[#A196B5] hover:text-[#D8B4FE] hover:bg-white/5 transition"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-0.5">
            {libraryData?.ownPlaylists?.map((pl) => (
              <Link
                key={pl.id}
                href={`/playlists/${pl.id}`}
                className={`flex items-center gap-2.5 px-3.5 py-1.5 rounded-lg text-xs transition truncate ${
                  pathname === `/playlists/${pl.id}`
                    ? 'text-[#D8B4FE] bg-white/[0.05]'
                    : 'text-[#A196B5] hover:text-[#F7F4FF]'
                }`}
              >
                <ListMusic className="w-3.5 h-3.5 shrink-0 opacity-60" />
                <span className="truncate">{pl.title}</span>
              </Link>
            ))}
          </div>
        </div>

        <div className="p-3 border-t border-white/[0.06] space-y-1">
          {canInstallPwa && (
            <button
              onClick={handleInstallPwa}
              className="w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-medium text-[#D8B4FE] bg-[#7C3AED]/15 hover:bg-[#7C3AED]/25 transition"
            >
              <Download className="w-3.5 h-3.5 text-[#A855F7]" /> Install TUNIFY App
            </button>
          )}
          <Link
            href="/artist-studio"
            className={`flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-medium transition ${
              pathname === '/artist-studio'
                ? 'bg-[#7C3AED]/20 text-[#D8B4FE]'
                : 'text-[#A196B5] hover:text-[#F7F4FF] hover:bg-white/[0.04]'
            }`}
          >
            <Mic2 className="w-3.5 h-3.5" /> Artist Studio
          </Link>
          {user?.role === 'ADMIN' && (
            <Link
              href="/admin"
              className={`flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-medium transition ${
                pathname === '/admin'
                  ? 'bg-[#7C3AED]/20 text-[#D8B4FE]'
                  : 'text-amber-300/90 hover:text-amber-200 hover:bg-amber-500/10'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Admin Dashboard
            </Link>
          )}
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div
        className={`relative z-10 flex-1 flex flex-col min-w-0 w-full md:pl-64 transition-all duration-300 ${
          queueOpen || lyricsOpen ? 'lg:pr-96' : ''
        }`}
      >
        {/* Top Sticky Header */}
        <header className="sticky top-0 z-20 h-14 md:h-16 px-3 sm:px-4 md:px-8 flex items-center justify-between gap-2 bg-[#090710]/85 backdrop-blur-xl border-b border-white/[0.06] pt-safe">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link href="/home" className="md:hidden shrink-0">
              <TunifyWordmark size="sm" />
            </Link>

            <button
              onClick={() => router.push('/search')}
              className="hidden sm:flex items-center gap-2.5 w-56 md:w-72 lg:w-96 px-4 py-2 rounded-full bg-[#171020] border border-white/[0.07] text-xs text-[#A196B5] hover:border-[#7C3AED]/50 transition text-left"
            >
              <Search className="w-3.5 h-3.5 text-[#A855F7] shrink-0" />
              <span className="truncate">Search songs, artists, lyrics, genres...</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {canInstallPwa && (
              <button
                onClick={handleInstallPwa}
                className="md:hidden p-2 rounded-full bg-[#7C3AED]/20 text-[#D8B4FE]"
                title="Install TUNIFY"
              >
                <Download className="w-4 h-4" />
              </button>
            )}
            <Link
              href="/full-songs"
              className="md:hidden p-2 rounded-full text-[#A196B5] hover:text-[#D8B4FE]"
              title="Full Songs"
            >
              <Disc3 className="w-4 h-4" />
            </Link>
            <Link
              href="/explore"
              className="md:hidden p-2 rounded-full text-[#A196B5] hover:text-[#D8B4FE]"
              title="Explore"
            >
              <Compass className="w-4 h-4" />
            </Link>

            {user ? (
              <>
                <Link
                  href="/settings"
                  className="p-2 rounded-full text-[#A196B5] hover:text-[#F7F4FF] hover:bg-white/5 transition"
                  title="Settings"
                >
                  <Settings className="w-4 h-4" />
                </Link>
                <Link
                  href="/profile"
                  className="flex items-center gap-2 pl-1 pr-2 sm:pr-3 py-1 rounded-full bg-[#171020] border border-white/[0.08] hover:border-[#7C3AED]/50 transition"
                >
                  <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#7C3AED] to-[#A855F7] overflow-hidden flex items-center justify-center text-xs font-bold text-[#F7F4FF] shrink-0">
                    {user.profile?.avatarUrl ? (
                      <img src={user.profile.avatarUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      (user.profile?.displayName || user.email).slice(0, 1).toUpperCase()
                    )}
                  </div>
                  <span className="hidden sm:inline text-xs font-medium text-[#F7F4FF] max-w-[110px] truncate">
                    {user.profile?.displayName || user.email}
                  </span>
                </Link>
                <button
                  onClick={handleLogout}
                  title="Sign out"
                  className="hidden sm:inline-flex p-2 rounded-full text-[#A196B5] hover:text-rose-400 hover:bg-white/5 transition"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="px-3 py-2 rounded-full text-xs font-medium text-[#F7F4FF] hover:text-[#D8B4FE] transition"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  className="px-4 py-2 rounded-full text-xs font-semibold bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] transition shadow-[0_0_20px_-6px_rgba(124,58,237,0.7)]"
                >
                  Sign Up
                </Link>
              </>
            )}
          </div>
        </header>

        {/* Main Content */}
        <main
          className={`flex-1 px-3 sm:px-4 md:px-8 pt-5 md:pt-6 ${
            currentTrack ? 'pb-40 md:pb-28' : 'pb-24 md:pb-28'
          } max-w-[1600px] w-full mx-auto min-w-0`}
        >
          {children}
        </main>
      </div>

      {/* Right Queue Drawer */}
      <QueueDrawer />

      {/* Persistent Global Audio Player */}
      <PlayerBar />

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#090710]/95 border-t border-white/[0.08] backdrop-blur-2xl pb-safe"
      >
        <div className="h-[58px] flex items-center justify-around px-1">
          {[
            { href: '/home', label: 'Home', icon: Home },
            { href: '/search', label: 'Search', icon: Search },
            { href: '/library', label: 'Library', icon: Library },
            { href: user ? '/profile' : '/login', label: user ? 'Profile' : 'Account', icon: UserIcon },
          ].map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href === '/library' && (pathname === '/liked' || pathname === '/history'));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-0.5 min-w-[60px] min-h-[44px] text-[10px] font-medium transition ${
                  active ? 'text-[#D8B4FE]' : 'text-[#A196B5]'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'text-[#A855F7] stroke-[2.3]' : ''}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
