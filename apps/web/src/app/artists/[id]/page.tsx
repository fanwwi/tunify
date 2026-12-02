'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Play,
  CheckCircle2,
  UserPlus,
  UserCheck,
  Disc3,
  ExternalLink,
  ListMusic,
  Radio,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { usePlayerStore } from '@/store/player-store';
import { TrackRow } from '@/components/music/TrackRow';
import { AlbumCard, ArtistCard, PlaylistCard } from '@/components/music/MediaCards';
import { useToast } from '@/components/providers/ToastProvider';
import { formatCompactNumber, getFallbackGradient } from '@/lib/format';
import type { AlbumSummary, ArtistSummary, PlaylistSummary, Track } from '@/types';

interface ArtistDetail extends ArtistSummary {
  isFollowing: boolean;
  albums: AlbumSummary[];
  singles: AlbumSummary[];
  tracks: Track[];
  similarArtists: ArtistSummary[];
  relatedPlaylists: PlaylistSummary[];
}

export default function ArtistPage() {
  const params = useParams<{ id: string }>();
  const { user } = useAuthStore();
  const { playTrack } = usePlayerStore();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: artist, isLoading } = useQuery({
    queryKey: ['artist', params.id],
    queryFn: () => apiFetch<ArtistDetail>(`/catalog/artists/${params.id}`),
  });

  const handleFollow = async () => {
    if (!user) {
      toast('Sign in to follow artists', 'info');
      return;
    }
    if (!artist) return;
    try {
      const res = await apiFetch<{ following: boolean }>(`/catalog/artists/${artist.id}/follow`, {
        method: 'POST',
      });
      queryClient.invalidateQueries({ queryKey: ['artist', params.id] });
      toast(res.following ? `Following ${artist.name}` : `Unfollowed ${artist.name}`, 'success');
    } catch {
      toast('Could not update follow status', 'error');
    }
  };

  return (
    <AppShell>
      {isLoading ? (
        <div className="py-20 text-center text-sm text-[#A196B5]">Loading artist...</div>
      ) : !artist ? (
        <div className="py-20 text-center text-sm text-[#A196B5]">Artist not found.</div>
      ) : (
        <div className="space-y-9 min-w-0">
          {/* Artist Hero */}
          <section className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-[#A855F7]/15 via-[#171020] to-[#090710] border border-white/[0.08] p-5 sm:p-7 md:p-10">
            <div className="flex flex-col sm:flex-row items-center sm:items-end gap-6">
              <div className="w-32 h-32 sm:w-40 sm:h-40 md:w-44 md:h-44 rounded-full overflow-hidden shrink-0 border-2 border-[#A855F7]/40 shadow-2xl">
                {artist.imageUrl ? (
                  <img src={artist.imageUrl} alt={artist.name} className="w-full h-full object-cover" />
                ) : (
                  <div
                    className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(artist.id)} flex items-center justify-center text-4xl font-bold`}
                  >
                    {artist.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>

              <div className="flex-1 text-center sm:text-left min-w-0">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1.5">
                  {artist.verified && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#A855F7]">
                      <CheckCircle2 className="w-4 h-4" /> Verified Artist
                    </span>
                  )}
                  {artist.country && (
                    <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-medium text-[#A196B5]">
                      {artist.country}
                    </span>
                  )}
                  {artist.genres?.slice(0, 3).map((g) => (
                    <span
                      key={g}
                      className="px-2 py-0.5 rounded-full bg-[#7C3AED]/15 text-[10px] font-medium text-[#D8B4FE]"
                    >
                      {g}
                    </span>
                  ))}
                </div>

                <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-[#F7F4FF]">
                  {artist.name}
                </h1>

                <p className="text-xs sm:text-sm text-[#A196B5] mt-2">
                  {artist.monthlyListeners && artist.monthlyListeners > 0
                    ? `${formatCompactNumber(artist.monthlyListeners)} monthly listeners • `
                    : ''}
                  {artist._count?.followers ?? 0} TUNIFY followers •{' '}
                  {artist._count?.tracks ?? 0} tracks • {artist._count?.albums ?? 0} releases
                </p>

                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 mt-5">
                  {artist.tracks[0] && (
                    <>
                      <button
                        onClick={() =>
                          playTrack(artist.tracks[0], artist.tracks, {
                            type: 'artist',
                            id: artist.id,
                          })
                        }
                        className="px-6 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-sm font-semibold transition flex items-center gap-2"
                      >
                        <Play className="w-4 h-4 fill-current" /> Play Top Tracks
                      </button>
                      <button
                        onClick={async () => {
                          try {
                            const radio = await apiFetch<{ title: string; tracks: Track[] }>(
                              `/recommendations/radio/artist/${artist.id}`,
                            );
                            if (radio.tracks[0]) {
                              playTrack(radio.tracks[0], radio.tracks, {
                                type: 'artist_radio',
                                id: artist.id,
                              });
                              toast(`Started ${radio.title}`, 'success');
                            }
                          } catch {
                            toast('Could not start artist radio', 'error');
                          }
                        }}
                        className="px-5 py-2.5 rounded-full bg-[#1E162A] hover:bg-white/10 border border-white/10 text-sm font-medium text-[#F7F4FF] transition flex items-center gap-2"
                      >
                        <Radio className="w-4 h-4 text-[#A855F7]" /> Artist Radio
                      </button>
                    </>
                  )}
                  <button
                    onClick={handleFollow}
                    className={`px-5 py-2.5 rounded-full text-sm font-medium border transition flex items-center gap-2 ${
                      artist.isFollowing
                        ? 'bg-[#7C3AED]/15 border-[#A855F7]/40 text-[#A855F7]'
                        : 'bg-[#1E162A] border-white/10 text-[#F7F4FF] hover:bg-white/10'
                    }`}
                  >
                    {artist.isFollowing ? (
                      <>
                        <UserCheck className="w-4 h-4" /> Following
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" /> Follow
                      </>
                    )}
                  </button>
                  {artist.externalUrls?.appleMusic && (
                    <a
                      href={artist.externalUrls.appleMusic}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#D8B4FE] inline-flex items-center gap-1.5"
                    >
                      Apple Music <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Popular Tracks */}
          <section>
            <h2 className="text-xl font-bold text-[#F7F4FF] mb-3.5">Popular Tracks</h2>
            <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-1.5 sm:p-2">
              {artist.tracks.length === 0 ? (
                <p className="p-6 text-sm text-[#A196B5] text-center">No published tracks yet.</p>
              ) : (
                artist.tracks.map((track, idx) => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    index={idx}
                    queue={artist.tracks}
                    context={{ type: 'artist', id: artist.id }}
                  />
                ))
              )}
            </div>
          </section>

          {/* Albums & EPs */}
          {artist.albums.length > 0 && (
            <section>
              <h2 className="text-xl font-bold text-[#F7F4FF] mb-3.5 flex items-center gap-2">
                <Disc3 className="w-5 h-5 text-[#A855F7]" /> Albums & EPs
              </h2>
              <div className="-mx-3 px-3 sm:mx-0 sm:px-0 flex gap-3.5 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-2 md:grid md:grid-cols-4 lg:grid-cols-5 md:overflow-visible">
                {artist.albums.map((al) => (
                  <div key={al.id} className="w-[156px] sm:w-[175px] md:w-auto shrink-0 snap-start">
                    <AlbumCard album={{ ...al, artist }} />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Singles */}
          {artist.singles?.length > 0 && (
            <section>
              <h2 className="text-xl font-bold text-[#F7F4FF] mb-3.5">Singles</h2>
              <div className="-mx-3 px-3 sm:mx-0 sm:px-0 flex gap-3.5 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-2 md:grid md:grid-cols-4 lg:grid-cols-5 md:overflow-visible">
                {artist.singles.map((al) => (
                  <div key={al.id} className="w-[156px] sm:w-[175px] md:w-auto shrink-0 snap-start">
                    <AlbumCard album={{ ...al, artist }} />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Related Playlists */}
          {artist.relatedPlaylists?.length > 0 && (
            <section>
              <h2 className="text-xl font-bold text-[#F7F4FF] mb-3.5 flex items-center gap-2">
                <ListMusic className="w-5 h-5 text-[#A855F7]" /> Featured On Playlists
              </h2>
              <div className="-mx-3 px-3 sm:mx-0 sm:px-0 flex gap-3.5 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-2 md:grid md:grid-cols-4 lg:grid-cols-5 md:overflow-visible">
                {artist.relatedPlaylists.map((pl) => (
                  <div key={pl.id} className="w-[156px] sm:w-[175px] md:w-auto shrink-0 snap-start">
                    <PlaylistCard playlist={pl} />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Bio */}
          {artist.bio && (
            <section className="rounded-2xl bg-[#171020] border border-white/[0.06] p-6">
              <h2 className="text-lg font-bold text-[#F7F4FF] mb-2">About {artist.name}</h2>
              <p className="text-sm text-[#A196B5] leading-relaxed max-w-3xl">{artist.bio}</p>
            </section>
          )}

          {/* Similar Artists */}
          {artist.similarArtists.length > 0 && (
            <section>
              <h2 className="text-xl font-bold text-[#F7F4FF] mb-3.5">Fans Also Listen To</h2>
              <div className="-mx-3 px-3 sm:mx-0 sm:px-0 flex gap-3.5 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-2 md:grid md:grid-cols-4 lg:grid-cols-6 md:overflow-visible">
                {artist.similarArtists.map((sim) => (
                  <div key={sim.id} className="w-[144px] sm:w-[164px] md:w-auto shrink-0 snap-start">
                    <ArtistCard artist={sim} />
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}
