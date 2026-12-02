'use client';

import React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Play, Disc3, ShieldCheck, ExternalLink } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { apiFetch } from '@/lib/api';
import { usePlayerStore } from '@/store/player-store';
import { TrackRow } from '@/components/music/TrackRow';
import { AlbumCard } from '@/components/music/MediaCards';
import { formatDuration, formatYear, getFallbackGradient } from '@/lib/format';
import type { AlbumSummary, ArtistSummary, Track } from '@/types';

interface AlbumDetail extends AlbumSummary {
  artist: ArtistSummary;
  tracks: Track[];
  moreByArtist: AlbumSummary[];
}

export default function AlbumPage() {
  const params = useParams<{ id: string }>();
  const { playTrack } = usePlayerStore();

  const { data: album, isLoading } = useQuery({
    queryKey: ['album', params.id],
    queryFn: () => apiFetch<AlbumDetail>(`/catalog/albums/${params.id}`),
  });

  const totalSec = album?.tracks.reduce((sum, t) => sum + (t.duration || 0), 0) ?? 0;

  return (
    <AppShell>
      {isLoading ? (
        <div className="py-20 text-center text-sm text-[#A196B5]">Loading album...</div>
      ) : !album ? (
        <div className="py-20 text-center text-sm text-[#A196B5]">Album not found.</div>
      ) : (
        <div className="space-y-8">
          {/* Album Header */}
          <section className="rounded-3xl bg-gradient-to-br from-[#1E162A] via-[#171020] to-[#090710] border border-white/[0.08] p-6 md:p-8 flex flex-col sm:flex-row items-center sm:items-end gap-7">
            <div className="w-48 h-48 md:w-56 md:h-56 rounded-2xl overflow-hidden shrink-0 shadow-2xl border border-white/10">
              {album.coverUrl ? (
                <img src={album.coverUrl} alt={album.title} className="w-full h-full object-cover" />
              ) : (
                <div
                  className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(album.id)} flex items-center justify-center`}
                >
                  <Disc3 className="w-16 h-16 text-white/30" />
                </div>
              )}
            </div>

            <div className="flex-1 text-center sm:text-left">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#A855F7]">
                {album.albumType || 'ALBUM'}
              </p>
              <h1 className="text-3xl md:text-5xl font-bold text-[#F7F4FF] mt-1">{album.title}</h1>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-sm text-[#A196B5] mt-3">
                <Link
                  href={`/artists/${album.artist.id}`}
                  className="text-[#F7F4FF] font-semibold hover:text-[#A855F7] transition"
                >
                  {album.artist.name}
                </Link>
                <span>•</span>
                <span>{formatYear(album.releaseDate)}</span>
                <span>•</span>
                <span>{album.tracks.length} tracks</span>
                <span>•</span>
                <span>{formatDuration(totalSec)}</span>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-center sm:justify-start gap-3">
                {album.tracks[0] && (
                  <button
                    onClick={() =>
                      playTrack(album.tracks[0], album.tracks, { type: 'album', id: album.id })
                    }
                    className="px-7 py-3 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-sm font-semibold transition inline-flex items-center gap-2 shadow-lg shadow-violet-500/20"
                  >
                    <Play className="w-4 h-4 fill-current" /> Play Album
                  </button>
                )}
                {album.externalUrls?.appleMusic && (
                  <a
                    href={album.externalUrls.appleMusic}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-3 rounded-full bg-white/[0.06] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#D8B4FE] inline-flex items-center gap-1.5"
                  >
                    Open on Apple Music <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          </section>

          {/* Tracklist */}
          <section className="rounded-2xl bg-[#171020] border border-white/[0.06] p-2">
            {album.tracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                index={idx}
                queue={album.tracks}
                context={{ type: 'album', id: album.id }}
                showAlbum={false}
              />
            ))}
          </section>

          {/* Source & License Attribution */}
          {album.tracks[0] && (
            <section className="rounded-2xl bg-[#171020]/70 border border-white/[0.05] p-5 text-xs text-[#A196B5] flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-[#A855F7] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-[#F7F4FF] font-medium">
                  License: {album.tracks[0].licenseType} • Source:{' '}
                  {album.tracks[0].sourceProvider.replace('_', ' ')}
                </p>
                <p>{album.tracks[0].attribution}</p>
              </div>
            </section>
          )}

          {/* More by Artist */}
          {album.moreByArtist.length > 0 && (
            <section>
              <h2 className="text-xl font-bold text-[#F7F4FF] mb-4">
                More by {album.artist.name}
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                {album.moreByArtist.map((al) => (
                  <AlbumCard key={al.id} album={al} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}
