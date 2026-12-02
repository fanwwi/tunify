import { Injectable, Logger } from '@nestjs/common';

export interface AudiusTrackItem {
  id: string;
  title: string;
  artistName: string;
  artistId: string;
  artistHandle: string;
  artistBio?: string;
  artistImageUrl?: string;
  artistVerified: boolean;
  artistFollowers: number;
  duration: number;
  genre: string;
  mood?: string;
  coverUrl?: string;
  streamUrl: string;
  permalinkUrl: string;
  releaseDate?: Date;
  playCount: number;
  favoriteCount: number;
}

interface RawAudiusTrack {
  id: string;
  title?: string;
  duration?: number;
  genre?: string;
  mood?: string;
  release_date?: string;
  permalink?: string;
  play_count?: number;
  favorite_count?: number;
  is_streamable?: boolean;
  artwork?: {
    '150x150'?: string;
    '480x480'?: string;
    '1000x1000'?: string;
  };
  user?: {
    id: string;
    name?: string;
    handle?: string;
    bio?: string;
    is_verified?: boolean;
    follower_count?: number;
    profile_picture?: {
      '150x150'?: string;
      '480x480'?: string;
      '1000x1000'?: string;
    };
  };
}

const AUDIUS_GENRE_MAP: Record<string, string> = {
  electronic: 'Electronic',
  house: 'Electronic',
  techno: 'Electronic',
  dubstep: 'Electronic',
  trap: 'Rap',
  'hip-hop/rap': 'Hip-Hop',
  'hip-hop': 'Hip-Hop',
  rap: 'Rap',
  'r&b/soul': 'R&B',
  'r&b': 'R&B',
  soul: 'Soul',
  pop: 'Pop',
  alternative: 'Alternative',
  indie: 'Indie',
  rock: 'Rock',
  ambient: 'Ambient',
  jazz: 'Jazz',
  classical: 'Classical',
  latin: 'Latin',
  'lo-fi': 'Lo-Fi',
  world: 'World',
  folk: 'Folk',
};

const TRENDING_GENRES = [
  '',
  'Electronic',
  'Hip-Hop/Rap',
  'R&B/Soul',
  'Pop',
  'Alternative',
  'Rock',
  'Ambient',
  'Jazz',
  'Latin',
  'Classical',
];

@Injectable()
export class AudiusProvider {
  private readonly logger = new Logger(AudiusProvider.name);
  readonly providerKey = 'audius';
  readonly apiBaseUrl = 'https://api.audius.co/v1';

  private sanitize(str?: string): string {
    if (!str) return '';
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

  private normalizeGenre(raw?: string): string {
    if (!raw) return 'Electronic';
    const lower = raw.toLowerCase();
    for (const [key, val] of Object.entries(AUDIUS_GENRE_MAP)) {
      if (lower.includes(key)) return val;
    }
    return 'Electronic';
  }

  private async fetchJson<T>(url: string): Promise<T | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json', 'User-Agent': 'SonoraMusicPlatform/4.0' },
      });
      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async fetchFullLengthTracks(targetLimit = 140): Promise<AudiusTrackItem[]> {
    const results: AudiusTrackItem[] = [];
    const seenIds = new Set<string>();
    const perArtistCount = new Map<string, number>();

    const endpoints: string[] = [
      ...TRENDING_GENRES.map(
        (g) =>
          `${this.apiBaseUrl}/tracks/trending?app_name=SONORA&limit=25${
            g ? `&genre=${encodeURIComponent(g)}` : ''
          }`,
      ),
      `${this.apiBaseUrl}/tracks/trending/underground?app_name=SONORA&limit=30`,
    ];

    for (const url of endpoints) {
      if (results.length >= targetLimit) break;
      const payload = await this.fetchJson<{ data?: RawAudiusTrack[] }>(url);
      const rows = payload?.data ?? [];

      for (const t of rows) {
        if (results.length >= targetLimit) break;
        if (!t.id || seenIds.has(t.id) || t.is_streamable === false) continue;

        const duration = Math.round(t.duration || 0);
        // Strictly full-length tracks (90s to 10m) — never short clips/previews!
        if (duration < 90 || duration > 600) continue;

        const title = this.sanitize(t.title).slice(0, 120);
        const artistName = this.sanitize(t.user?.name || t.user?.handle).slice(0, 80);
        if (title.length < 2 || artistName.length < 2) continue;

        // Avoid spammy/DJ-mix/preview titles
        if (/\b(preview|snippet|teaser|podcast|interview|episode|radio show)\b/i.test(title)) {
          continue;
        }

        const artistId = t.user?.id || artistName.toLowerCase();
        const artistCount = perArtistCount.get(artistId) || 0;
        if (artistCount >= 3) continue; // Keep high artist diversity

        const coverUrl =
          t.artwork?.['480x480'] || t.artwork?.['1000x1000'] || t.artwork?.['150x150'];
        if (!coverUrl) continue;

        seenIds.add(t.id);
        perArtistCount.set(artistId, artistCount + 1);

        const releaseDate = t.release_date ? new Date(t.release_date) : undefined;
        results.push({
          id: t.id,
          title,
          artistName,
          artistId,
          artistHandle: this.sanitize(t.user?.handle || artistName),
          artistBio: this.sanitize(t.user?.bio).slice(0, 350) || undefined,
          artistImageUrl:
            t.user?.profile_picture?.['480x480'] ||
            t.user?.profile_picture?.['150x150'] ||
            coverUrl,
          artistVerified: Boolean(t.user?.is_verified),
          artistFollowers: t.user?.follower_count || 0,
          duration,
          genre: this.normalizeGenre(t.genre),
          mood: this.sanitize(t.mood) || undefined,
          coverUrl,
          streamUrl: `${this.apiBaseUrl}/tracks/${t.id}/stream?app_name=SONORA`,
          permalinkUrl: t.permalink ? `https://audius.co${t.permalink}` : `https://audius.co`,
          releaseDate:
            releaseDate && !Number.isNaN(releaseDate.getTime()) ? releaseDate : undefined,
          playCount: t.play_count || 0,
          favoriteCount: t.favorite_count || 0,
        });
      }
    }

    this.logger.log(`Audius provider fetched ${results.length} verified full-length tracks`);
    return results;
  }
}
