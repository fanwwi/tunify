'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Mic2,
  Upload,
  Disc3,
  Trash2,
  Play,
  BarChart3,
  Clock,
  CheckCircle2,
  AlertCircle,
  Music,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { usePlayerStore } from '@/store/player-store';
import { useToast } from '@/components/providers/ToastProvider';
import { formatCompactNumber, formatDuration } from '@/lib/format';
import type { AlbumSummary, ArtistSummary, Genre, Track } from '@/types';

interface StudioDashboard {
  hasArtistProfile: boolean;
  artist: (ArtistSummary & {
    albums: AlbumSummary[];
    tracks: Track[];
    releases: Array<{
      id: string;
      title: string;
      status: string;
      submittedAt: string;
      reviewNotes?: string | null;
    }>;
  }) | null;
  analytics?: {
    totalPlays: number;
    followers: number;
    uniqueListeners: number;
    totalLikes: number;
    publishedTracks: number;
    pendingTracks: number;
  };
}

export default function ArtistStudioPage() {
  const { user } = useAuthStore();
  const { playTrack, currentTime } = usePlayerStore();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Synchronized Lyrics & Subtitle Editor state
  const [lyricsTrackId, setLyricsTrackId] = useState('');
  const [lyricsLang, setLyricsLang] = useState('en');
  const [lyricsIsTranslation, setLyricsIsTranslation] = useState(false);
  const [lyricsContent, setLyricsContent] = useState('');
  const [subtitleContent, setSubtitleContent] = useState('');

  // Onboarding / Artist Profile form
  const [artistName, setArtistName] = useState('');
  const [artistBio, setArtistBio] = useState('');
  const [artistCountry, setArtistCountry] = useState('');

  // Album creation form
  const [albumTitle, setAlbumTitle] = useState('');
  const [albumType, setAlbumType] = useState('ALBUM');
  const [albumCoverUrl, setAlbumCoverUrl] = useState('');

  // Track upload form
  const [trackTitle, setTrackTitle] = useState('');
  const [trackDuration, setTrackDuration] = useState('180');
  const [trackAlbumId, setTrackAlbumId] = useState('');
  const [trackGenreId, setTrackGenreId] = useState('');
  const [trackLicense, setTrackLicense] = useState('CC BY 4.0');
  const [trackExplicit, setTrackExplicit] = useState(false);
  const [trackCoverUrl, setTrackCoverUrl] = useState('');
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['artist-studio', user?.id],
    queryFn: () => apiFetch<StudioDashboard>('/artist-studio/dashboard'),
    enabled: Boolean(user),
  });

  const { data: genres } = useQuery({
    queryKey: ['genres-list'],
    queryFn: () => apiFetch<Genre[]>('/catalog/genres'),
  });

  const handleSaveArtistProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/artist-studio/profile', {
        method: 'POST',
        body: JSON.stringify({
          name: artistName,
          bio: artistBio || undefined,
          country: artistCountry || undefined,
        }),
      });
      queryClient.invalidateQueries({ queryKey: ['artist-studio'] });
      toast('Artist profile saved!', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleUploadImage = async (
    file: File,
    onDone: (url: string) => void,
  ) => {
    const fd = new FormData();
    fd.append('file', file);
    try {
      const asset = await apiFetch<{ url: string }>(
        '/storage/upload?kind=image&folder=covers',
        { method: 'POST', body: fd },
      );
      onDone(asset.url);
      toast('Cover artwork uploaded', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleCreateAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/artist-studio/albums', {
        method: 'POST',
        body: JSON.stringify({
          title: albumTitle,
          albumType,
          coverUrl: albumCoverUrl || undefined,
        }),
      });
      setAlbumTitle('');
      setAlbumCoverUrl('');
      queryClient.invalidateQueries({ queryKey: ['artist-studio'] });
      toast('Album created (pending approval when tracks are added)', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleAudioFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setAudioFile(file);
    if (file) {
      // Auto-detect real duration in browser
      const url = URL.createObjectURL(file);
      const audio = new Audio(url);
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setTrackDuration(String(Math.round(audio.duration)));
        }
        URL.revokeObjectURL(url);
      };
    }
  };

  const handleUploadTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!audioFile) {
      toast('Please select an audio file (MP3, WAV, OGG, FLAC)', 'error');
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('audio', audioFile);
      fd.append('title', trackTitle);
      fd.append('duration', trackDuration);
      if (trackAlbumId) fd.append('albumId', trackAlbumId);
      if (trackGenreId) fd.append('genreIds', trackGenreId);
      if (trackCoverUrl) fd.append('coverUrl', trackCoverUrl);
      fd.append('licenseType', trackLicense);
      fd.append('explicit', String(trackExplicit));

      await apiFetch('/artist-studio/tracks', {
        method: 'POST',
        body: fd,
      });
      setTrackTitle('');
      setAudioFile(null);
      setTrackCoverUrl('');
      queryClient.invalidateQueries({ queryKey: ['artist-studio'] });
      toast('Track uploaded and submitted for Admin approval!', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleStampTimestamp = () => {
    const mins = Math.floor(currentTime / 60)
      .toString()
      .padStart(2, '0');
    const secs = (currentTime % 60).toFixed(2).padStart(5, '0');
    setLyricsContent((prev) => `${prev ? prev + '\n' : ''}[${mins}:${secs}] `);
  };

  const handleSubmitLyrics = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lyricsTrackId || !lyricsContent.trim()) return;
    try {
      await apiFetch(`/lyrics/track/${lyricsTrackId}`, {
        method: 'POST',
        body: JSON.stringify({
          language: lyricsLang,
          content: lyricsContent,
          isTranslation: lyricsIsTranslation,
        }),
      });
      toast('Synchronized lyrics submitted for Admin approval!', 'success');
      setLyricsContent('');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleSubmitSubtitle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lyricsTrackId || !subtitleContent.trim()) return;
    try {
      await apiFetch(`/lyrics/track/${lyricsTrackId}/subtitles`, {
        method: 'POST',
        body: JSON.stringify({
          language: lyricsLang,
          content: subtitleContent,
        }),
      });
      toast('Subtitles uploaded and submitted for approval!', 'success');
      setSubtitleContent('');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleDeleteTrack = async (trackId: string) => {
    if (!confirm('Delete this track permanently?')) return;
    try {
      await apiFetch(`/artist-studio/tracks/${trackId}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['artist-studio'] });
      toast('Track deleted', 'info');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  return (
    <AppShell>
      {!user ? (
        <div className="rounded-3xl bg-[#171020] border border-white/[0.08] p-12 text-center max-w-lg mx-auto mt-12">
          <Mic2 className="w-10 h-10 text-[#A855F7] mx-auto mb-3" />
          <h1 className="text-2xl font-bold text-[#F7F4FF]">TUNIFY Artist Studio</h1>
          <p className="text-sm text-[#A196B5] mt-2 mb-6">
            Sign in to create your artist profile, upload authorized releases, and track listener
            analytics.
          </p>
          <Link
            href="/login"
            className="px-6 py-3 rounded-full bg-[#7C3AED] text-[#F7F4FF] text-sm font-semibold"
          >
            Sign In
          </Link>
        </div>
      ) : isLoading ? (
        <div className="py-20 text-center text-sm text-[#A196B5]">Loading Artist Studio...</div>
      ) : !data?.hasArtistProfile ? (
        <div className="max-w-xl mx-auto rounded-3xl bg-[#171020] border border-white/[0.08] p-8 mt-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#7C3AED]/20 text-[#A855F7] flex items-center justify-center">
              <Mic2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#F7F4FF]">Launch Your Artist Profile</h1>
              <p className="text-xs text-[#A196B5]">
                Publish authorized audio directly to TUNIFY with moderation review.
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveArtistProfile} className="space-y-4">
            <input
              required
              value={artistName}
              onChange={(e) => setArtistName(e.target.value)}
              placeholder="Artist / Band Name"
              className="w-full px-4 py-3 rounded-xl bg-[#090710] border border-white/10 text-sm text-white"
            />
            <textarea
              value={artistBio}
              onChange={(e) => setArtistBio(e.target.value)}
              rows={3}
              placeholder="Artist bio..."
              className="w-full px-4 py-3 rounded-xl bg-[#090710] border border-white/10 text-sm text-white"
            />
            <input
              value={artistCountry}
              onChange={(e) => setArtistCountry(e.target.value)}
              placeholder="Country (e.g., US, UK, JP)"
              className="w-full px-4 py-3 rounded-xl bg-[#090710] border border-white/10 text-sm text-white"
            />
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-sm font-semibold transition"
            >
              Create Artist Profile
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#A855F7] flex items-center gap-1.5 mb-1">
                <Mic2 className="w-3.5 h-3.5" /> Artist Studio
              </p>
              <h1 className="text-3xl font-bold text-[#F7F4FF]">{data.artist?.name}</h1>
              <p className="text-xs text-[#A196B5] mt-1">
                All newly uploaded releases enter moderation for admin approval prior to public
                publishing.
              </p>
            </div>
            {data.artist && (
              <Link
                href={`/artists/${data.artist.id}`}
                className="px-4 py-2 rounded-full bg-[#1E162A] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#F7F4FF]"
              >
                View Public Artist Page →
              </Link>
            )}
          </div>

          {/* Analytics */}
          {data.analytics && (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              {[
                { label: 'Total Plays', value: formatCompactNumber(data.analytics.totalPlays) },
                { label: 'Followers', value: data.analytics.followers },
                { label: 'Unique Listeners', value: data.analytics.uniqueListeners },
                { label: 'Published Tracks', value: data.analytics.publishedTracks },
                { label: 'Pending Review', value: data.analytics.pendingTracks },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl bg-[#171020] border border-white/[0.06] p-4"
                >
                  <p className="text-xs text-[#A196B5] flex items-center gap-1.5">
                    <BarChart3 className="w-3.5 h-3.5 text-[#A855F7]" /> {stat.label}
                  </p>
                  <p className="text-2xl font-bold text-[#F7F4FF] mt-1">{stat.value}</p>
                </div>
              ))}
            </div>
          )}

          {/* Upload Track + Create Album */}
          <div className="grid lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleUploadTrack}
              className="lg:col-span-7 rounded-2xl bg-[#171020] border border-white/[0.07] p-6 space-y-4"
            >
              <h2 className="text-lg font-bold text-[#F7F4FF] flex items-center gap-2">
                <Upload className="w-4 h-4 text-[#A855F7]" /> Upload Authorized Track
              </h2>

              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  required
                  value={trackTitle}
                  onChange={(e) => setTrackTitle(e.target.value)}
                  placeholder="Track title"
                  className="px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-sm text-white"
                />
                <input
                  type="number"
                  min={5}
                  value={trackDuration}
                  onChange={(e) => setTrackDuration(e.target.value)}
                  placeholder="Duration (seconds)"
                  className="px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-sm text-white"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <select
                  value={trackAlbumId}
                  onChange={(e) => setTrackAlbumId(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-xs text-white"
                >
                  <option value="">Single (No Album)</option>
                  {data.artist?.albums.map((al) => (
                    <option key={al.id} value={al.id}>
                      {al.title}
                    </option>
                  ))}
                </select>
                <select
                  value={trackGenreId}
                  onChange={(e) => setTrackGenreId(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-xs text-white"
                >
                  <option value="">Select Genre</option>
                  {genres?.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  value={trackLicense}
                  onChange={(e) => setTrackLicense(e.target.value)}
                  placeholder="License (e.g., CC BY 4.0)"
                  className="px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-xs text-white"
                />
                <label className="flex items-center gap-2 text-xs text-[#A196B5] px-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={trackExplicit}
                    onChange={(e) => setTrackExplicit(e.target.checked)}
                  />
                  Explicit content
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <label className="flex flex-col items-center justify-center p-4 rounded-xl bg-[#090710] border border-dashed border-white/15 hover:border-[#A855F7] cursor-pointer text-xs text-[#A196B5] transition">
                  <Music className="w-5 h-5 text-[#A855F7] mb-1" />
                  <span className="truncate max-w-full">
                    {audioFile ? audioFile.name : 'Select Audio File (MP3/WAV/OGG)'}
                  </span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={handleAudioFileChange}
                  />
                </label>

                <label className="flex flex-col items-center justify-center p-4 rounded-xl bg-[#090710] border border-dashed border-white/15 hover:border-[#A855F7] cursor-pointer text-xs text-[#A196B5] transition">
                  <Upload className="w-5 h-5 text-[#A855F7] mb-1" />
                  <span>{trackCoverUrl ? 'Cover Uploaded ✓' : 'Upload Track Cover Art'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadImage(f, setTrackCoverUrl);
                    }}
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={uploading}
                className="px-6 py-2.5 rounded-xl bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-xs font-semibold transition disabled:opacity-50"
              >
                {uploading ? 'Uploading...' : 'Submit Track for Approval'}
              </button>
            </form>

            {/* Create Album */}
            <form
              onSubmit={handleCreateAlbum}
              className="lg:col-span-5 rounded-2xl bg-[#171020] border border-white/[0.07] p-6 space-y-4"
            >
              <h2 className="text-lg font-bold text-[#F7F4FF] flex items-center gap-2">
                <Disc3 className="w-4 h-4 text-[#A855F7]" /> Create New Album / EP
              </h2>
              <input
                required
                value={albumTitle}
                onChange={(e) => setAlbumTitle(e.target.value)}
                placeholder="Album title"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-sm text-white"
              />
              <select
                value={albumType}
                onChange={(e) => setAlbumType(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-xs text-white"
              >
                <option value="ALBUM">Album</option>
                <option value="EP">EP</option>
                <option value="SINGLE">Single</option>
              </select>
              <label className="flex flex-col items-center justify-center p-4 rounded-xl bg-[#090710] border border-dashed border-white/15 hover:border-[#A855F7] cursor-pointer text-xs text-[#A196B5] transition">
                <Upload className="w-5 h-5 text-[#A855F7] mb-1" />
                <span>{albumCoverUrl ? 'Album Cover Uploaded ✓' : 'Upload Album Cover Art'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadImage(f, setAlbumCoverUrl);
                  }}
                />
              </label>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-[#1E162A] hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#F7F4FF]"
              >
                Create Album
              </button>
            </form>
          </div>

          {/* Synchronized Lyrics & Subtitles Editor */}
          {data.artist?.tracks && data.artist.tracks.length > 0 && (
            <section className="rounded-2xl bg-[#171020] border border-white/[0.07] p-5 sm:p-6 space-y-5">
              <div>
                <h2 className="text-lg font-bold text-[#F7F4FF]">
                  Synchronized Lyrics &amp; Subtitles Editor
                </h2>
                <p className="text-xs text-[#A196B5] mt-0.5">
                  Play your track, tap &ldquo;Stamp Current Time&rdquo; to sync LRC lines, or
                  upload WebVTT/SRT subtitles in English, Russian, or Kyrgyz.
                </p>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <select
                  value={lyricsTrackId}
                  onChange={(e) => setLyricsTrackId(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-xs text-white"
                >
                  <option value="">Select your track...</option>
                  {data.artist.tracks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
                <select
                  value={lyricsLang}
                  onChange={(e) => setLyricsLang(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-xs text-white"
                >
                  <option value="en">English (en)</option>
                  <option value="ru">Russian (ru)</option>
                  <option value="ky">Kyrgyz (ky)</option>
                  <option value="uz">Uzbek (uz)</option>
                  <option value="tr">Turkish (tr)</option>
                  <option value="ko">Korean (ko)</option>
                  <option value="es">Spanish (es)</option>
                </select>
                <label className="flex items-center gap-2 text-xs text-[#A196B5] px-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lyricsIsTranslation}
                    onChange={(e) => setLyricsIsTranslation(e.target.checked)}
                  />
                  Mark as translated lyrics
                </label>
              </div>

              <div className="grid lg:grid-cols-2 gap-5">
                <form onSubmit={handleSubmitLyrics} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#F7F4FF]">
                      LRC / Word-Timed Lyrics
                    </span>
                    <button
                      type="button"
                      onClick={handleStampTimestamp}
                      className="px-3 py-1 rounded-lg bg-[#7C3AED]/20 text-[#A855F7] text-xs font-semibold hover:bg-[#7C3AED]/30"
                    >
                      + Stamp Current Time ({formatDuration(currentTime)})
                    </button>
                  </div>
                  <textarea
                    value={lyricsContent}
                    onChange={(e) => setLyricsContent(e.target.value)}
                    rows={6}
                    placeholder={'[00:05.00] First synchronized lyric line...\n[00:10.50] <00:10.50>Word <00:11.00>level <00:11.50>highlight'}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-xs font-mono text-white"
                  />
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-[#7C3AED] text-[#F7F4FF] text-xs font-semibold"
                  >
                    Submit Lyrics for Admin Review
                  </button>
                </form>

                <form onSubmit={handleSubmitSubtitle} className="space-y-3">
                  <span className="text-xs font-semibold text-[#F7F4FF] block">
                    WebVTT / SRT Subtitles
                  </span>
                  <textarea
                    value={subtitleContent}
                    onChange={(e) => setSubtitleContent(e.target.value)}
                    rows={6}
                    placeholder={'WEBVTT\n\n00:00:01.000 --> 00:00:05.000\nFirst subtitle caption'}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-xs font-mono text-white"
                  />
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-[#1E162A] hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#F7F4FF]"
                  >
                    Upload Subtitles
                  </button>
                </form>
              </div>
            </section>
          )}

          {/* Manage Tracks */}
          <section className="rounded-2xl bg-[#171020] border border-white/[0.07] p-5">
            <h2 className="text-lg font-bold text-[#F7F4FF] mb-4">Your Catalog Tracks</h2>
            {!data.artist?.tracks.length ? (
              <p className="text-xs text-[#A196B5] py-6 text-center">No tracks uploaded yet.</p>
            ) : (
              <div className="space-y-2">
                {data.artist.tracks.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#1E162A]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        onClick={() => playTrack(t, data.artist!.tracks)}
                        className="w-9 h-9 rounded-lg bg-[#7C3AED]/20 text-[#D8B4FE] flex items-center justify-center shrink-0 hover:bg-[#7C3AED] hover:text-[#F7F4FF] transition"
                      >
                        <Play className="w-4 h-4 fill-current" />
                      </button>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#F7F4FF] truncate">{t.title}</p>
                        <p className="text-xs text-[#A196B5]">
                          {formatDuration(t.duration)} • {t.playCount} plays • {t.licenseType}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-semibold flex items-center gap-1 ${
                          t.status === 'PUBLISHED'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : t.status === 'REJECTED'
                              ? 'bg-rose-500/15 text-rose-300'
                              : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {t.status === 'PUBLISHED' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : t.status === 'REJECTED' ? (
                          <AlertCircle className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {t.status}
                      </span>
                      <button
                        onClick={() => handleDeleteTrack(t.id)}
                        className="p-1.5 text-[#A196B5] hover:text-rose-400 transition"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}
