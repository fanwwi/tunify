import { Injectable, Logger } from '@nestjs/common';
import { AlbumType, PlaybackAvailability } from '@prisma/client';

export interface CatalogArtistExpansion {
  artistName: string;
  artistSourceId: string;
  artistExternalUrl?: string;
  primaryGenre: string;
  artistImageUrl?: string;
  albums: Array<{
    title: string;
    sourceId: string;
    albumType: AlbumType;
    releaseDate?: Date;
    coverUrl?: string;
    externalUrl?: string;
    genre: string;
  }>;
  tracks: Array<{
    title: string;
    sourceId: string;
    albumTitle?: string;
    albumSourceId?: string;
    duration: number;
    trackNumber: number;
    releaseDate?: Date;
    coverUrl?: string;
    previewUrl?: string;
    playbackAvailability: PlaybackAvailability;
    explicit: boolean;
    genre: string;
    externalUrl?: string;
    attribution: string;
    popularity: number;
  }>;
}

interface ITunesResult {
  wrapperType?: string;
  kind?: string;
  artistId?: number;
  collectionId?: number;
  trackId?: number;
  artistName?: string;
  collectionName?: string;
  trackName?: string;
  collectionType?: string;
  artistViewUrl?: string;
  collectionViewUrl?: string;
  trackViewUrl?: string;
  previewUrl?: string;
  artworkUrl100?: string;
  releaseDate?: string;
  trackExplicitness?: string;
  trackNumber?: number;
  trackTimeMillis?: number;
  trackCount?: number;
  primaryGenreName?: string;
}

const GENRE_NORMALIZE: Record<string, string> = {
  'hip-hop/rap': 'Hip-Hop',
  'hip-hop': 'Hip-Hop',
  rap: 'Rap',
  'r&b/soul': 'R&B',
  'r&b': 'R&B',
  soul: 'Soul',
  pop: 'Pop',
  'indie pop': 'Indie',
  'indie rock': 'Indie',
  indie: 'Indie',
  alternative: 'Alternative',
  'alternative rock': 'Alternative',
  rock: 'Rock',
  electronic: 'Electronic',
  dance: 'Electronic',
  jazz: 'Jazz',
  vocal: 'Jazz',
  'traditional pop': 'Jazz',
  classical: 'Classical',
  ambient: 'Ambient',
};

@Injectable()
export class ITunesCatalogProvider {
  private readonly logger = new Logger(ITunesCatalogProvider.name);
  readonly providerKey = 'apple_itunes';
  readonly apiBaseUrl = 'https://itunes.apple.com';

  sanitizeText(str: string): string {
    return str
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/[^\x20-\x7E]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  normalizeGenre(raw?: string, fallback = 'Pop'): string {
    if (!raw) return fallback;
    const key = raw.trim().toLowerCase();
    return GENRE_NORMALIZE[key] || fallback;
  }

  private hiResArtwork(url?: string): string | undefined {
    if (!url) return undefined;
    return url.replace(/\/\d+x\d+bb\./, '/600x600bb.');
  }

  private async fetchJson<T>(url: string): Promise<T | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'SonoraMusicPlatform/3.0',
          Accept: 'application/json',
        },
      });
      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async fetchArtistCatalog(
    queryName: string,
    defaultGenre: string,
    maxTracks = 22,
  ): Promise<CatalogArtistExpansion | null> {
    // 1. Find verified artist ID via iTunes Search
    const searchUrl = `${this.apiBaseUrl}/search?term=${encodeURIComponent(queryName)}&entity=musicArtist&limit=5`;
    const artistSearch = await this.fetchJson<{ results?: ITunesResult[] }>(searchUrl);
    const candidates = artistSearch?.results ?? [];

    const normalizedQuery = this.sanitizeText(queryName).toLowerCase();
    const matchedArtist =
      candidates.find(
        (c) => this.sanitizeText(c.artistName || '').toLowerCase() === normalizedQuery,
      ) || candidates[0];

    if (!matchedArtist?.artistId) {
      this.logger.warn(`Could not resolve iTunes artist for "${queryName}"`);
      return null;
    }

    const artistId = matchedArtist.artistId;
    const cleanArtistName = this.sanitizeText(matchedArtist.artistName || queryName);
    const primaryGenre = this.normalizeGenre(matchedArtist.primaryGenreName, defaultGenre);

    // 2. Fetch albums & top songs by verified artistId via iTunes Lookup
    const [albumLookup, songLookup] = await Promise.all([
      this.fetchJson<{ results?: ITunesResult[] }>(
        `${this.apiBaseUrl}/lookup?id=${artistId}&entity=album&limit=12`,
      ),
      this.fetchJson<{ results?: ITunesResult[] }>(
        `${this.apiBaseUrl}/lookup?id=${artistId}&entity=song&limit=${maxTracks + 10}`,
      ),
    ]);

    const albumRows = (albumLookup?.results ?? []).filter(
      (r) => r.wrapperType === 'collection' && r.collectionId && r.collectionName,
    );

    const seenAlbumTitles = new Set<string>();
    const albums: CatalogArtistExpansion['albums'] = [];
    for (const al of albumRows) {
      const title = this.sanitizeText(al.collectionName || '');
      if (!title) continue;
      const dedupKey = title.toLowerCase().replace(/\s*\(deluxe.*\)|\s*\(explicit.*\)/i, '').trim();
      if (seenAlbumTitles.has(dedupKey)) continue;
      seenAlbumTitles.add(dedupKey);

      const isSingle =
        /\b-\s*Single\b/i.test(title) || (al.trackCount !== undefined && al.trackCount <= 3);
      const isEp = /\b-\s*EP\b/i.test(title) || (al.trackCount !== undefined && al.trackCount >= 4 && al.trackCount <= 6);

      albums.push({
        title: title.slice(0, 120),
        sourceId: `itunes_album_${al.collectionId}`,
        albumType: isSingle ? AlbumType.SINGLE : isEp ? AlbumType.EP : AlbumType.ALBUM,
        releaseDate: al.releaseDate ? new Date(al.releaseDate) : undefined,
        coverUrl: this.hiResArtwork(al.artworkUrl100),
        externalUrl: al.collectionViewUrl,
        genre: this.normalizeGenre(al.primaryGenreName, primaryGenre),
      });
    }

    const songRows = (songLookup?.results ?? []).filter(
      (r) =>
        r.wrapperType === 'track' &&
        r.kind === 'song' &&
        r.trackId &&
        r.trackName &&
        r.artistId === artistId,
    );

    const seenTrackTitles = new Set<string>();
    const tracks: CatalogArtistExpansion['tracks'] = [];

    for (let i = 0; i < songRows.length && tracks.length < maxTracks; i++) {
      const s = songRows[i];
      const title = this.sanitizeText(s.trackName || '');
      if (!title) continue;
      const dedupKey = title.toLowerCase();
      if (seenTrackTitles.has(dedupKey)) continue;
      seenTrackTitles.add(dedupKey);

      const albumTitle = s.collectionName ? this.sanitizeText(s.collectionName).slice(0, 120) : undefined;
      const albumSourceId = s.collectionId ? `itunes_album_${s.collectionId}` : undefined;
      const coverUrl = this.hiResArtwork(s.artworkUrl100);
      const hasPreview = Boolean(s.previewUrl && s.previewUrl.startsWith('https://'));

      // Also ensure the track's album is present in albums array
      if (albumSourceId && albumTitle && !albums.some((a) => a.sourceId === albumSourceId)) {
        const isSingle = /\b-\s*Single\b/i.test(albumTitle);
        albums.push({
          title: albumTitle,
          sourceId: albumSourceId,
          albumType: isSingle ? AlbumType.SINGLE : AlbumType.ALBUM,
          releaseDate: s.releaseDate ? new Date(s.releaseDate) : undefined,
          coverUrl,
          externalUrl: s.collectionViewUrl,
          genre: this.normalizeGenre(s.primaryGenreName, primaryGenre),
        });
      }

      tracks.push({
        title: title.slice(0, 120),
        sourceId: `itunes_track_${s.trackId}`,
        albumTitle,
        albumSourceId,
        duration: Math.max(30, Math.round((s.trackTimeMillis || 180000) / 1000)),
        trackNumber: s.trackNumber || 1,
        releaseDate: s.releaseDate ? new Date(s.releaseDate) : undefined,
        coverUrl,
        previewUrl: hasPreview ? s.previewUrl : undefined,
        playbackAvailability: hasPreview
          ? PlaybackAvailability.PREVIEW_ONLY
          : PlaybackAvailability.METADATA_ONLY,
        explicit: s.trackExplicitness === 'explicit',
        genre: this.normalizeGenre(s.primaryGenreName, primaryGenre),
        externalUrl: s.trackViewUrl,
        attribution: `"${title}" by ${cleanArtistName} — Verified catalog metadata & authorized 30s preview via Apple iTunes Catalog`,
        popularity: Math.max(50, 99 - i * 2),
      });
    }

    const artistImageUrl = albums[0]?.coverUrl || tracks[0]?.coverUrl;

    return {
      artistName: cleanArtistName,
      artistSourceId: `itunes_artist_${artistId}`,
      artistExternalUrl: matchedArtist.artistViewUrl,
      primaryGenre,
      artistImageUrl,
      albums,
      tracks,
    };
  }
}
