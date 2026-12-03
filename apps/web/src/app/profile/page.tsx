'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Settings, BarChart3, User as UserIcon, Sparkles, ListMusic } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { ErrorState } from '@/components/ui/StateViews';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import type { PlaylistSummary } from '@/types';

interface ProfileResponse {
  userId: string;
  username: string;
  displayName: string;
  bio?: string | null;
  avatarUrl?: string | null;
  country?: string | null;
  role: string;
  joinedAt: string;
  counts: {
    followers: number;
    followingUsers: number;
    likedTracks: number;
    playlists: number;
    listeningHistory: number;
  };
  favoriteGenres: string[];
  favoriteArtists: Array<{
    id: string;
    channelId: string;
    artistName: string;
    thumbnailUrl?: string | null;
  }>;
  publicPlaylists: PlaylistSummary[];
}

export default function ProfilePage() {
  const { user } = useAuthStore();

  const { data: profile, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['profile', user?.profile?.username],
    queryFn: () => apiFetch<ProfileResponse>(`/users/${user!.profile!.username}`),
    enabled: Boolean(user?.profile?.username),
  });

  return (
    <AppShell>
      {!user ? (
        <div className="rounded-3xl bg-[#171020] border border-white/[0.08] p-12 text-center max-w-lg mx-auto mt-12">
          <UserIcon className="w-10 h-10 text-[#A855F7] mx-auto mb-3" />
          <h1 className="text-2xl font-bold text-[#F7F4FF]">User Profile</h1>
          <p className="text-sm text-[#A196B5] mt-2 mb-6">
            Sign in to customize your profile, avatar, regional preferences, and playlists.
          </p>
          <Link
            href="/login"
            className="px-6 py-3 rounded-full bg-[#7C3AED] text-[#F7F4FF] text-sm font-semibold"
          >
            Sign In
          </Link>
        </div>
      ) : isError ? (
        <ErrorState error={error} context="profile" onRetry={() => refetch()} />
      ) : isLoading || !profile ? (
        <div className="py-20 text-center text-sm text-[#A196B5]">Loading profile...</div>
      ) : (
        <div className="space-y-9">
          <section className="rounded-3xl bg-gradient-to-br from-[#7C3AED]/22 via-[#150E22] to-[#0E0917] p-4 min-[360px]:p-6 md:p-8 flex flex-col sm:flex-row items-center sm:items-end gap-5 sm:gap-6 tunify-glow-soft">
            <div className="w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32 rounded-full overflow-hidden bg-gradient-to-br from-[#7C3AED] to-[#A855F7] flex items-center justify-center text-3xl font-bold text-white shrink-0 tunify-glow">
              {profile.avatarUrl ? (
                <img src={profile.avatarUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                profile.displayName.slice(0, 1).toUpperCase()
              )}
            </div>

            <div className="flex-1 min-w-0 text-center sm:text-left">
              <span className="text-xs font-medium text-[#D8B4FE]/80 break-all">
                @{profile.username}
              </span>
              <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#F7F4FF] mt-1 tracking-tight break-words">
                {profile.displayName}
              </h1>
              {profile.bio && (
                <p className="text-sm text-[#A196B5] mt-2 max-w-xl break-words">{profile.bio}</p>
              )}

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1.5 text-xs text-[#A196B5] mt-4">
                <span><strong className="text-[#F7F4FF]">{profile.counts.playlists}</strong> Playlists</span>
                <span><strong className="text-[#F7F4FF]">{profile.counts.likedTracks}</strong> Favorites</span>
                <span><strong className="text-[#F7F4FF]">{profile.counts.followers}</strong> Followers</span>
                <span><strong className="text-[#F7F4FF]">{profile.counts.listeningHistory}</strong> Plays</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
              <Link
                href="/history"
                className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium leading-none text-[#F7F4FF] inline-flex items-center gap-2 transition"
              >
                <BarChart3 className="w-3.5 h-3.5 text-[#A855F7] shrink-0" />
                <span>Taste</span>
              </Link>
              <Link
                href="/settings"
                className="px-4 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-xs font-semibold leading-none inline-flex items-center gap-2 tunify-btn-glow transition"
              >
                <Settings className="w-3.5 h-3.5 shrink-0" />
                <span>Settings</span>
              </Link>
            </div>
          </section>

          {profile.favoriteGenres.length > 0 && (
            <section>
              <h2 className="text-lg font-bold text-[#F7F4FF] mb-3">Favorite Genres</h2>
              <div className="flex flex-wrap gap-2">
                {profile.favoriteGenres.map((g) => (
                  <Link
                    key={g}
                    href={`/explore?category=${encodeURIComponent(g.toLowerCase())}`}
                    className="px-4 py-2 rounded-full text-xs font-medium bg-[#7C3AED]/18 text-[#D8B4FE] hover:bg-[#7C3AED]/35 transition"
                  >
                    {g}
                  </Link>
                ))}
              </div>
            </section>
          )}

          {profile.publicPlaylists.length > 0 && (
            <section>
              <h2 className="text-lg font-bold text-[#F7F4FF] mb-4">Public Playlists</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
                {profile.publicPlaylists.map((pl) => (
                  <Link
                    key={pl.id}
                    href={`/playlists/${pl.id}`}
                    className="rounded-2xl bg-white/[0.025] hover:bg-white/[0.06] p-3 sm:p-4 space-y-2.5 sm:space-y-3 transition min-w-0"
                  >
                    <div className="aspect-square rounded-xl bg-[#7C3AED]/18 overflow-hidden flex items-center justify-center">
                      {pl.coverUrl ? (
                        <img src={pl.coverUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <ListMusic className="w-8 h-8 text-[#A855F7]" />
                      )}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#F7F4FF] truncate">{pl.title}</p>
                      <p className="text-xs text-[#A196B5]">{pl._count?.items ?? 0} songs</p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {profile.favoriteArtists.length > 0 && (
            <section>
              <h2 className="text-lg font-bold text-[#F7F4FF] mb-4">Favorite Artists</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                {profile.favoriteArtists.map((a) => (
                  <Link
                    key={a.id}
                    href={`/channel/${a.channelId}?name=${encodeURIComponent(a.artistName)}`}
                    className="rounded-2xl bg-white/[0.025] hover:bg-white/[0.06] p-4 text-center transition"
                  >
                    <div className="w-16 h-16 mx-auto rounded-full bg-[#7C3AED]/20 overflow-hidden mb-2 flex items-center justify-center">
                      {a.thumbnailUrl ? (
                        <img src={a.thumbnailUrl} alt={a.artistName} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-lg font-bold text-[#D8B4FE]">
                          {a.artistName.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-bold text-[#F7F4FF] truncate">{a.artistName}</p>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}
