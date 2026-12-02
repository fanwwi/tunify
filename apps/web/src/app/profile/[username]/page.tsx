'use client';

import React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus, UserCheck, ListMusic } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { ErrorState } from '@/components/ui/StateViews';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { useToast } from '@/components/providers/ToastProvider';
import type { PlaylistSummary } from '@/types';

interface PublicProfile {
  userId: string;
  username: string;
  displayName: string;
  bio?: string | null;
  avatarUrl?: string | null;
  isFollowing: boolean;
  counts: { followers: number; followingUsers: number; playlists: number };
  favoriteArtists: Array<{
    id: string;
    channelId: string;
    artistName: string;
    thumbnailUrl?: string | null;
  }>;
  publicPlaylists: PlaylistSummary[];
}

export default function PublicUserProfilePage() {
  const params = useParams<{ username: string }>();
  const { user } = useAuthStore();
  const { toast, notifyError } = useToast();
  const queryClient = useQueryClient();

  const { data: profile, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['public-profile', params.username],
    queryFn: () => apiFetch<PublicProfile>(`/users/${params.username}`),
  });

  const handleFollow = async () => {
    if (!user || !profile) {
      toast('Sign in to follow users', 'info');
      return;
    }
    try {
      const res = await apiFetch<{ following: boolean }>(`/users/${profile.userId}/follow`, {
        method: 'POST',
      });
      queryClient.invalidateQueries({ queryKey: ['public-profile', params.username] });
      toast(res.following ? `Following ${profile.displayName}` : 'Unfollowed user', 'success');
    } catch (err) {
      notifyError(err, 'profile');
    }
  };

  return (
    <AppShell>
      {isLoading ? (
        <div className="py-20 text-center text-sm text-[#A196B5]">Loading profile...</div>
      ) : isError ? (
        <ErrorState error={error} context="profile" onRetry={() => refetch()} />
      ) : !profile ? (
        <div className="py-20 text-center text-sm text-[#A196B5]">User not found.</div>
      ) : (
        <div className="space-y-8">
          <section className="rounded-3xl bg-[#171020] border border-white/[0.08] p-8 flex flex-col sm:flex-row items-center gap-6">
            <div className="w-28 h-28 rounded-full overflow-hidden bg-gradient-to-br from-[#7C3AED] to-[#A855F7] flex items-center justify-center text-3xl font-bold text-white">
              {profile.avatarUrl ? (
                <img src={profile.avatarUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                profile.displayName.slice(0, 1).toUpperCase()
              )}
            </div>
            <div className="flex-1 text-center sm:text-left">
              <p className="text-xs text-[#A855F7]">@{profile.username}</p>
              <h1 className="text-3xl font-bold text-[#F7F4FF]">{profile.displayName}</h1>
              {profile.bio && <p className="text-sm text-[#A196B5] mt-1">{profile.bio}</p>}
              <p className="text-xs text-[#A196B5] mt-3">
                {profile.counts.followers} followers • {profile.counts.playlists} playlists
              </p>
            </div>
            {user?.id !== profile.userId && (
              <button
                onClick={handleFollow}
                className="px-5 py-2.5 rounded-full bg-[#7C3AED] text-[#F7F4FF] text-xs font-semibold flex items-center gap-1.5"
              >
                {profile.isFollowing ? (
                  <>
                    <UserCheck className="w-4 h-4" /> Following
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" /> Follow
                  </>
                )}
              </button>
            )}
          </section>

          {profile.publicPlaylists.length > 0 && (
            <section>
              <h2 className="text-xl font-bold text-[#F7F4FF] mb-4">Public Playlists</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                {profile.publicPlaylists.map((pl) => (
                  <Link
                    key={pl.id}
                    href={`/playlists/${pl.id}`}
                    className="rounded-2xl bg-[#171020] hover:bg-[#1E152B] border border-white/[0.07] p-4 space-y-3 transition"
                  >
                    <div className="aspect-square rounded-xl bg-[#7C3AED]/20 overflow-hidden flex items-center justify-center">
                      {pl.coverUrl ? (
                        <img src={pl.coverUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <ListMusic className="w-8 h-8 text-[#A855F7]" />
                      )}
                    </div>
                    <p className="text-sm font-bold text-[#F7F4FF] truncate">{pl.title}</p>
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
