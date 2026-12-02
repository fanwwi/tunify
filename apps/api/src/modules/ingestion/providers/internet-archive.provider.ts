import { Injectable, Logger } from '@nestjs/common';
import { IngestedTrackInput, MusicProviderAdapter } from './provider.interface';

interface IASearchDoc {
  identifier: string;
  title?: string;
  creator?: string | string[];
  date?: string;
  year?: string | number;
  licenseurl?: string;
  subject?: string | string[];
  description?: string | string[];
}

interface IAFile {
  name: string;
  format?: string;
  title?: string;
  artist?: string;
  creator?: string;
  album?: string;
  track?: string;
  length?: string;
  size?: string;
  source?: string;
}

interface IAMetadataResponse {
  metadata?: {
    identifier?: string;
    title?: string;
    creator?: string | string[];
    date?: string;
    year?: string;
    licenseurl?: string;
    subject?: string | string[];
    description?: string | string[];
  };
  files?: IAFile[];
}

interface GenreQuery {
  genre: string;
  query: string;
  maxItems: number;
}

const GENRE_QUERIES: GenreQuery[] = [
  {
    genre: 'Electronic',
    query: 'mediatype:(audio) AND licenseurl:(*creativecommons*) AND subject:(electronic OR ambient OR synth OR techno) AND format:("VBR MP3")',
    maxItems: 10,
  },
  {
    genre: 'Ambient',
    query: 'mediatype:(audio) AND licenseurl:(*creativecommons*) AND subject:(ambient OR drone OR chillout OR soundscape) AND format:("VBR MP3")',
    maxItems: 10,
  },
  {
    genre: 'Classical',
    query: 'mediatype:(audio) AND (licenseurl:(*creativecommons*) OR licenseurl:(*publicdomain*)) AND subject:(classical OR piano OR symphony OR bach OR mozart OR chopin) AND format:("VBR MP3")',
    maxItems: 10,
  },
  {
    genre: 'Jazz',
    query: 'mediatype:(audio) AND (licenseurl:(*creativecommons*) OR licenseurl:(*publicdomain*)) AND subject:(jazz OR blues OR swing) AND format:("VBR MP3")',
    maxItems: 9,
  },
  {
    genre: 'Rock',
    query: 'mediatype:(audio) AND licenseurl:(*creativecommons*) AND subject:(rock OR indie OR alternative OR punk) AND format:("VBR MP3")',
    maxItems: 10,
  },
  {
    genre: 'Hip-Hop',
    query: 'mediatype:(audio) AND licenseurl:(*creativecommons*) AND subject:("hip-hop" OR "hip hop" OR rap OR beats OR instrumental) AND format:("VBR MP3")',
    maxItems: 9,
  },
  {
    genre: 'Folk',
    query: 'mediatype:(audio) AND (licenseurl:(*creativecommons*) OR licenseurl:(*publicdomain*)) AND subject:(folk OR acoustic OR guitar) AND format:("VBR MP3")',
    maxItems: 9,
  },
  {
    genre: 'Lo-Fi',
    query: 'mediatype:(audio) AND licenseurl:(*creativecommons*) AND subject:(lofi OR "lo-fi" OR chillhop OR downtempo) AND format:("VBR MP3")',
    maxItems: 9,
  },
  {
    genre: 'Synthwave',
    query: 'mediatype:(audio) AND licenseurl:(*creativecommons*) AND subject:(synthwave OR synthpop OR chiptune OR retro) AND format:("VBR MP3")',
    maxItems: 9,
  },
  {
    genre: 'World',
    query: 'mediatype:(audio) AND (licenseurl:(*creativecommons*) OR licenseurl:(*publicdomain*)) AND subject:(world OR reggae OR dub OR latin) AND format:("VBR MP3")',
    maxItems: 8,
  },
];

@Injectable()
export class InternetArchiveProvider implements MusicProviderAdapter {
  private readonly logger = new Logger(InternetArchiveProvider.name);
  readonly providerKey = 'internet_archive';
  readonly displayName = 'Internet Archive (Creative Commons & Public Domain)';
  readonly apiBaseUrl = 'https://archive.org';

  isConfigured(): boolean {
    return process.env.INTERNET_ARCHIVE_ENABLED !== 'false';
  }

  private parseDuration(lengthStr?: string): number {
    if (!lengthStr) return 0;
    if (lengthStr.includes(':')) {
      const parts = lengthStr.split(':').map((n) => parseFloat(n));
      if (parts.length === 3) {
        return Math.round((parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0));
      }
      if (parts.length === 2) {
        return Math.round((parts[0] || 0) * 60 + (parts[1] || 0));
      }
    }
    const sec = parseFloat(lengthStr);
    return Number.isFinite(sec) ? Math.round(sec) : 0;
  }

  private normalizeString(val?: string | string[]): string {
    if (!val) return '';
    return (Array.isArray(val) ? val[0] : val).trim();
  }

  private cleanText(str: string): string {
    return str
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private formatLicense(licenseUrl?: string): { licenseType: string; licenseUrl: string } {
    const url = (licenseUrl || '').trim();
    const lower = url.toLowerCase();
    if (lower.includes('publicdomain/zero') || lower.includes('cc0')) {
      return { licenseType: 'CC0 1.0 Public Domain', licenseUrl: url || 'https://creativecommons.org/publicdomain/zero/1.0/' };
    }
    if (lower.includes('publicdomain/mark') || lower.includes('publicdomain')) {
      return { licenseType: 'Public Domain', licenseUrl: url || 'https://creativecommons.org/publicdomain/mark/1.0/' };
    }
    if (lower.includes('by-nc-sa')) {
      return { licenseType: 'CC BY-NC-SA', licenseUrl: url };
    }
    if (lower.includes('by-nc-nd')) {
      return { licenseType: 'CC BY-NC-ND', licenseUrl: url };
    }
    if (lower.includes('by-nc')) {
      return { licenseType: 'CC BY-NC', licenseUrl: url };
    }
    if (lower.includes('by-sa')) {
      return { licenseType: 'CC BY-SA', licenseUrl: url };
    }
    if (lower.includes('by/')) {
      return { licenseType: 'CC BY', licenseUrl: url };
    }
    return {
      licenseType: 'Creative Commons',
      licenseUrl: url || 'https://creativecommons.org/licenses/by/4.0/',
    };
  }

  private parseYearDate(dateStr?: string, year?: string | number): Date | undefined {
    const raw = (dateStr || String(year || '')).trim();
    if (!raw) return undefined;
    const match = raw.match(/\d{4}/);
    if (!match) return undefined;
    const yr = parseInt(match[0], 10);
    if (yr < 1900 || yr > new Date().getFullYear() + 1) return undefined;
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return parsed;
    return new Date(`${yr}-01-01T00:00:00.000Z`);
  }

  private deriveTitleFromFilename(filename: string): string {
    return filename
      .replace(/^.*\//, '')
      .replace(/\.[^.]+$/, '')
      .replace(/^\d+[\s._-]+/, '')
      .replace(/[_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private async fetchJson<T>(url: string, timeoutMs = 15000): Promise<T | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': process.env.MUSICBRAINZ_USER_AGENT || 'SonoraMusicPlatform/1.0.0',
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

  async fetchTracks(options?: { limit?: number; genres?: string[] }): Promise<IngestedTrackInput[]> {
    const targetLimit = options?.limit ?? 240;
    const activeQueries = options?.genres?.length
      ? GENRE_QUERIES.filter((q) =>
          options.genres!.some((g) => g.toLowerCase() === q.genre.toLowerCase()),
        )
      : GENRE_QUERIES;

    const results: IngestedTrackInput[] = [];
    const seenIds = new Set<string>();
    const seenItemIds = new Set<string>();

    for (const gq of activeQueries) {
      if (results.length >= targetLimit) break;

      const params = new URLSearchParams({
        q: gq.query,
        output: 'json',
        rows: String(gq.maxItems * 2),
        page: '1',
      });
      params.append('fl[]', 'identifier');
      params.append('fl[]', 'title');
      params.append('fl[]', 'creator');
      params.append('fl[]', 'date');
      params.append('fl[]', 'year');
      params.append('fl[]', 'licenseurl');
      params.append('fl[]', 'subject');
      params.append('sort[]', 'downloads desc');

      const searchUrl = `${this.apiBaseUrl}/advancedsearch.php?${params.toString()}`;
      this.logger.log(`Querying Internet Archive for genre "${gq.genre}"...`);
      const searchData = await this.fetchJson<{ response?: { docs?: IASearchDoc[] } }>(searchUrl);
      const docs = searchData?.response?.docs ?? [];

      let itemsProcessed = 0;
      for (const doc of docs) {
        if (itemsProcessed >= gq.maxItems || results.length >= targetLimit) break;
        if (!doc.identifier || seenItemIds.has(doc.identifier)) continue;
        seenItemIds.add(doc.identifier);

        const meta = await this.fetchJson<IAMetadataResponse>(
          `${this.apiBaseUrl}/metadata/${encodeURIComponent(doc.identifier)}`,
          12000,
        );
        if (!meta?.files?.length) continue;

        const metadata = meta.metadata || {};
        const licenseRaw = metadata.licenseurl || doc.licenseurl || '';
        if (
          !licenseRaw.toLowerCase().includes('creativecommons') &&
          !licenseRaw.toLowerCase().includes('publicdomain')
        ) {
          continue;
        }
        const { licenseType, licenseUrl } = this.formatLicense(licenseRaw);

        // Find artwork image in item files or fallback to official IA thumbnail service
        const imageFile = meta.files.find(
          (f) =>
            /\.(jpg|jpeg|png|webp)$/i.test(f.name) &&
            !f.name.includes('__ia_thumb') &&
            !f.name.includes('_spectrogram') &&
            !f.name.includes('waveform'),
        );
        const coverUrl = imageFile
          ? `${this.apiBaseUrl}/download/${encodeURIComponent(doc.identifier)}/${imageFile.name
              .split('/')
              .map(encodeURIComponent)
              .join('/')}`
          : `${this.apiBaseUrl}/services/img/${encodeURIComponent(doc.identifier)}`;

        // Extract valid MP3 files (between 35 seconds and 15 minutes)
        const mp3Files = meta.files
          .filter(
            (f) =>
              /\.mp3$/i.test(f.name) &&
              (f.format === 'VBR MP3' || f.format === '128Kbps MP3' || f.format === 'MP3' || !f.format) &&
              !f.name.toLowerCase().includes('_64kb'),
          )
          .slice(0, 6);

        if (mp3Files.length === 0) continue;

        const defaultArtist =
          this.cleanText(this.normalizeString(metadata.creator) || this.normalizeString(doc.creator)) ||
          'Independent Collective';
        const albumTitle =
          this.cleanText(metadata.title || doc.title || doc.identifier)
            .slice(0, 120);
        const releaseDate = this.parseYearDate(metadata.date || doc.date, metadata.year || doc.year);
        const rawDesc = this.cleanText(this.normalizeString(metadata.description)).slice(0, 400);

        let addedFromItem = 0;
        for (let idx = 0; idx < mp3Files.length; idx++) {
          if (results.length >= targetLimit) break;
          const file = mp3Files[idx];
          const duration = this.parseDuration(file.length);
          if (duration < 35 || duration > 900) continue;

          const sourceId = `${doc.identifier}::${file.name}`;
          if (seenIds.has(sourceId)) continue;
          seenIds.add(sourceId);

          const trackTitle = this.cleanText(file.title || this.deriveTitleFromFilename(file.name)).slice(0, 120);
          if (!trackTitle || trackTitle.length < 2) continue;

          const artistName = this.cleanText(file.artist || file.creator || defaultArtist).slice(0, 100);
          const encodedFilePath = file.name.split('/').map(encodeURIComponent).join('/');
          const audioUrl = `${this.apiBaseUrl}/download/${encodeURIComponent(doc.identifier)}/${encodedFilePath}`;
          const parsedTrackNum = parseInt(String(file.track || '').split('/')[0], 10);

          results.push({
            title: trackTitle,
            artistName,
            artistSourceId: `ia_artist_${artistName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
            artistImageUrl: coverUrl,
            artistBio: rawDesc || `Licensed artist featured via Internet Archive (${gq.genre}).`,
            albumTitle: this.cleanText(file.album || albumTitle).slice(0, 120),
            albumSourceId: doc.identifier,
            albumReleaseDate: releaseDate,
            albumCoverUrl: coverUrl,
            duration,
            trackNumber: Number.isFinite(parsedTrackNum) && parsedTrackNum > 0 ? parsedTrackNum : idx + 1,
            releaseDate,
            coverUrl,
            audioUrl,
            mimeType: 'audio/mpeg',
            genres: [gq.genre],
            sourceProvider: this.providerKey,
            sourceId,
            licenseType,
            licenseUrl,
            attribution: `"${trackTitle}" by ${artistName} — from "${albumTitle}" via Internet Archive (${licenseType}: ${licenseUrl})`,
            explicit: false,
          });
          addedFromItem++;
        }

        if (addedFromItem > 0) itemsProcessed++;
      }
    }

    this.logger.log(`Internet Archive provider fetched ${results.length} verified CC/PD tracks`);
    return results;
  }
}
