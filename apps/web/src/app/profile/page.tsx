'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Settings, BarChart3, User as UserIcon, Sparkles } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { PlaylistCard, ArtistCard } from '@/components/music/MediaCards';
import type { ArtistSummary, Genre, PlaylistSummary } from '@/types';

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
  favoriteGenres: Genre[];
  followedArtists: ArtistSummary[];
  publicPlaylists: PlaylistSummary[];
}

export default function ProfilePage() {
  const { user } = useAuthStore();

  const { data: profile, isLoading } = useQuery({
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
            Sign in to customize your profile, avatar, favorite genres, and playlists.
          </p>
          <Link
            href="/login"
            className="px-6 py-3 rounded-full bg-[#7C3AED] text-[#F7F4FF] text-sm font-semibold"
          >
            Sign In
          </Link>
        </div>
      ) : isLoading || !profile ? (
        <div className="py-20 text-center text-sm text-[#A196B5]">Loading profile...</div>
      ) : (
        <div className="space-y-9">
          <section className="rounded-3xl bg-gradient-to-br from-[#A855F7]/15 via-[#171020] to-[#090710] border border-white/[0.08] p-6 md:p-8 flex flex-col sm:flex-row items-center sm:items-end gap-6">
            <div className="w-28 h-28 md:w-36 md:h-36 rounded-full overflow-hidden border-2 border-[#A855F7]/50 bg-gradient-to-br from-[#A855F7] to-[#6D28D9] flex items-center justify-center text-3xl font-bold text-[#090710] shrink-0">
              {profile.avatarUrl ? (
                <img src={profile.avatarUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                profile.displayName.slice(0, 1).toUpperCase()
              )}
            </div>

            <div className="flex-1 text-center sm:text-left">
              <span className="text-xs font-semibold uppercase tracking-widest text-[#A855F7]">
                @{profile.username} • {profile.role}
              </span>
              <h1 className="text-3xl md:text-4xl font-bold text-[#F7F4FF] mt-1">
                {profile.displayName}
              </h1>
              {profile.bio && (
                <p className="text-sm text-[#A196B5] mt-2 max-w-xl">{profile.bio}</p>
              )}

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4 text-xs text-[#A196B5] mt-4">
                <span><strong className="text-[#F7F4FF]">{profile.counts.playlists}</strong> Playlists</span>
                <span><strong className="text-[#F7F4FF]">{profile.counts.likedTracks}</strong> Liked Songs</span>
                <span><strong className="text-[#F7F4FF]">{profile.counts.followers}</strong> Followers</span>
                <span><strong className="text-[#F7F4FF]">{profile.counts.listeningHistory}</strong> Plays</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <Link
                href="/history"
                className="px-4 py-2.5 rounded-full bg-[#1E162A] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#F7F4FF] flex items-center gap-1.5"
              >
                <BarChart3 className="w-3.5 h-3.5 text-[#A855F7]" /> Stats
              </Link>
              <Link
                href="/settings"
                className="px-4 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-xs font-semibold flex items-center gap-1.5"
              >
                <Settings className="w-3.5 h-3.5" /> Edit Profile
              </Link>
            </div>
          </section>

          {profile.favoriteGenres.length > 0 && (
            <section>
              <h2 className="text-lg font-bold text-[#F7F4FF] mb-3 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#A855F7]" /> Favorite Genres
              </h2>
              <div className="flex flex-wrap gap-2">
                {profile.favoriteGenres.map((g) => (
                  <Link
                    key={g.id}
                    href={`/explore?genre=${g.slug}`}
                    className="px-4 py-2 rounded-full text-xs font-semibold border border-white/10 transition"
                    style={{ backgroundColor: `${g.color}25`, color: '#F7F4FF' }}
                  >
                    {g.name}
                  </Link>
                ))}
              </div>
            </section>
          )}

          {profile.publicPlaylists.length > 0 && (
            <section>
              <h2 className="text-xl font-bold text-[#F7F4FF] mb-4">Public Playlists</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                {profile.publicPlaylists.map((pl) => (
                  <PlaylistCard key={pl.id} playlist={pl} />
                ))}
              </div>
            </section>
          )}

          {profile.followedArtists.length > 0 && (
            <section>
              <h2 className="text-xl font-bold text-[#F7F4FF] mb-4">Favorite Artists</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                {profile.followedArtists.map((a) => (
                  <ArtistCard key={a.id} artist={a} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}
