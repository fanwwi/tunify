'use client';

import React from 'react';
import Link from 'next/link';
import { Play, Pause, CheckCircle2, Disc3 } from 'lucide-react';
import { usePlayerStore } from '@/store/player-store';
import { formatCompactNumber, formatYear, getFallbackGradient } from '@/lib/format';
import type { AlbumSummary, ArtistSummary, DailyMix, Genre, PlaylistSummary, Track } from '@/types';

export function TrackCard({ track, queue }: { track: Track; queue: Track[] }) {
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayerStore();
  const isCurrent = currentTrack?.id === track.id;

  return (
    <div className="group rounded-2xl bg-[#1E162A] border border-white/[0.05] hover:border-[#A855F7]/30 hover:bg-[#261C35] p-3.5 transition-all duration-200">
      <div className="relative aspect-square rounded-xl overflow-hidden mb-3.5 bg-[#171020]">
        {track.coverUrl ? (
          <img
            src={track.coverUrl}
            alt={track.title}
            className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
          />
        ) : (
          <div
            className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(track.id)} flex items-center justify-center`}
          >
            <Disc3 className="w-10 h-10 text-white/30" />
          </div>
        )}
        <button
          onClick={() => (isCurrent ? togglePlay() : playTrack(track, queue))}
          aria-label={`Play ${track.title}`}
          className={`absolute bottom-2.5 right-2.5 w-11 h-11 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] flex items-center justify-center shadow-xl shadow-black/50 transition-all duration-200 ${
            isCurrent
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0'
          }`}
        >
          {isCurrent && isPlaying ? (
            <Pause className="w-5 h-5 fill-current" />
          ) : (
            <Play className="w-5 h-5 fill-current ml-0.5" />
          )}
        </button>
      </div>
      <p className="text-sm font-semibold text-[#F7F4FF] truncate">{track.title}</p>
      <Link
        href={`/artists/${track.artist.id}`}
        className="text-xs text-[#A196B5] hover:text-[#F7F4FF] truncate block mt-0.5 transition"
      >
        {track.artist.name}
      </Link>
      {track.recommendationReason && (
        <p className="text-[11px] text-[#A855F7]/85 truncate mt-1">
          {track.recommendationReason}
        </p>
      )}
    </div>
  );
}

export function AlbumCard({ album }: { album: AlbumSummary }) {
  return (
    <Link
      href={`/albums/${album.id}`}
      className="group rounded-2xl bg-[#1E162A] border border-white/[0.05] hover:border-[#A855F7]/30 hover:bg-[#261C35] p-3.5 transition-all duration-200 block"
    >
      <div className="relative aspect-square rounded-xl overflow-hidden mb-3.5 bg-[#171020]">
        {album.coverUrl ? (
          <img
            src={album.coverUrl}
            alt={album.title}
            className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
          />
        ) : (
          <div
            className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(album.id)} flex items-center justify-center`}
          >
            <Disc3 className="w-10 h-10 text-white/30" />
          </div>
        )}
        <div className="absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-[#7C3AED] text-[#F7F4FF] flex items-center justify-center shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all">
          <Play className="w-4 h-4 fill-current ml-0.5" />
        </div>
      </div>
      <p className="text-sm font-semibold text-[#F7F4FF] truncate">{album.title}</p>
      <p className="text-xs text-[#A196B5] truncate mt-0.5">
        {album.artist?.name} • {formatYear(album.releaseDate)}
      </p>
    </Link>
  );
}

export function ArtistCard({ artist }: { artist: ArtistSummary }) {
  return (
    <Link
      href={`/artists/${artist.id}`}
      className="group rounded-2xl bg-[#1E162A] border border-white/[0.05] hover:border-[#A855F7]/30 hover:bg-[#261C35] p-4 transition-all duration-200 flex flex-col items-center text-center"
    >
      <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden mb-3.5 border-2 border-white/[0.08] group-hover:border-[#A855F7]/50 transition">
        {artist.imageUrl ? (
          <img
            src={artist.imageUrl}
            alt={artist.name}
            className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
          />
        ) : (
          <div
            className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(artist.id)} flex items-center justify-center text-xl font-bold`}
          >
            {artist.name.slice(0, 2).toUpperCase()}
          </div>
        )}
      </div>
      <div className="flex items-center gap-1 max-w-full">
        <p className="text-sm font-semibold text-[#F7F4FF] truncate">{artist.name}</p>
        {artist.verified && <CheckCircle2 className="w-3.5 h-3.5 text-[#A855F7] shrink-0" />}
      </div>
      <p className="text-xs text-[#A196B5] mt-0.5 truncate max-w-full">
        {artist.monthlyListeners && artist.monthlyListeners > 0
          ? `${formatCompactNumber(artist.monthlyListeners)} listeners`
          : artist.genres?.[0] || `${artist._count?.tracks ?? 0} tracks`}
      </p>
    </Link>
  );
}

export function PlaylistCard({ playlist }: { playlist: PlaylistSummary }) {
  return (
    <Link
      href={`/playlists/${playlist.id}`}
      className="group rounded-2xl bg-[#1E162A] border border-white/[0.05] hover:border-[#A855F7]/30 hover:bg-[#261C35] p-3.5 transition-all duration-200 block"
    >
      <div className="relative aspect-square rounded-xl overflow-hidden mb-3.5 bg-[#171020]">
        {playlist.coverUrl ? (
          <img
            src={playlist.coverUrl}
            alt={playlist.title}
            className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
          />
        ) : (
          <div
            className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(playlist.id)} flex items-center justify-center p-4`}
          >
            <span className="text-base font-bold text-white/90 text-center leading-tight">
              {playlist.title}
            </span>
          </div>
        )}
        {playlist.isEditorial && (
          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#090710]/80 text-[#A855F7] backdrop-blur-md border border-[#A855F7]/30">
            TUNIFY Editorial
          </span>
        )}
      </div>
      <p className="text-sm font-semibold text-[#F7F4FF] truncate">{playlist.title}</p>
      <p className="text-xs text-[#A196B5] truncate mt-0.5">
        {playlist._count?.tracks ?? 0} tracks • By{' '}
        {playlist.owner?.profile?.displayName || 'TUNIFY'}
      </p>
    </Link>
  );
}

export function DailyMixCard({ mix }: { mix: DailyMix }) {
  const { playTrack } = usePlayerStore();

  return (
    <div
      onClick={() => mix.tracks[0] && playTrack(mix.tracks[0], mix.tracks, { type: 'daily_mix', id: mix.id })}
      className="group cursor-pointer rounded-2xl bg-[#1E162A] border border-white/[0.06] hover:border-[#A855F7]/40 p-4 transition-all relative overflow-hidden"
    >
      <div
        className="absolute inset-0 opacity-15 group-hover:opacity-25 transition"
        style={{
          background: `radial-gradient(circle at top right, ${mix.genre.color}, transparent 70%)`,
        }}
      />
      <div className="relative flex items-center gap-4">
        <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 border border-white/10">
          {mix.coverUrl ? (
            <img src={mix.coverUrl} alt={mix.title} className="w-full h-full object-cover" />
          ) : (
            <div
              className="w-full h-full flex items-center justify-center font-bold text-lg"
              style={{ backgroundColor: `${mix.genre.color}33`, color: mix.genre.color }}
            >
              {mix.genre.name.slice(0, 2).toUpperCase()}
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <span
            className="text-[10px] font-bold uppercase tracking-widest"
            style={{ color: mix.genre.color }}
          >
            {mix.genre.name}
          </span>
          <h3 className="text-sm font-bold text-[#F7F4FF] truncate">{mix.title}</h3>
          <p className="text-xs text-[#A196B5] truncate mt-0.5">{mix.subtitle}</p>
        </div>
        <div className="w-10 h-10 rounded-full bg-[#7C3AED] text-[#F7F4FF] flex items-center justify-center shrink-0 shadow-lg group-hover:scale-105 transition">
          <Play className="w-4 h-4 fill-current ml-0.5" />
        </div>
      </div>
    </div>
  );
}

export function GenreCard({ genre, active, onClick }: { genre: Genre; active?: boolean; onClick?: () => void }) {
  const inner = (
    <div
      className={`relative rounded-2xl p-4 h-28 overflow-hidden border transition-all flex flex-col justify-between ${
        active
          ? 'border-[#A855F7] ring-2 ring-[#A855F7]/30'
          : 'border-white/[0.06] hover:border-white/20'
      }`}
      style={{
        background: `linear-gradient(135deg, ${genre.color}38 0%, #1E162A 75%)`,
      }}
    >
      <div className="flex items-center justify-between">
        <span className="text-base font-bold text-[#F7F4FF]">{genre.name}</span>
        <span
          className="w-2.5 h-2.5 rounded-full"
          style={{ backgroundColor: genre.color }}
        />
      </div>
      <span className="text-xs text-[#A196B5]">
        {genre._count?.tracks ?? 0} tracks
      </span>
    </div>
  );

  if (onClick) {
    return (
      <button onClick={onClick} className="text-left w-full">
        {inner}
      </button>
    );
  }

  return <Link href={`/explore?genre=${genre.slug}`}>{inner}</Link>;
}
