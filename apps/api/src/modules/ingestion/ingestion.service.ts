import { Injectable, Logger } from '@nestjs/common';
import { ContentStatus, IngestionStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InternetArchiveProvider } from './providers/internet-archive.provider';
import { JamendoProvider } from './providers/jamendo.provider';
import { MusicBrainzProvider } from './providers/musicbrainz.provider';
import { IngestedTrackInput, MusicProviderAdapter } from './providers/provider.interface';
import { slugify } from '../../common/utils/slug.util';

const GENRE_META: Record<
  string,
  { color: string; description: string; bpm: number; energy: number; valence: number; acousticness: number }
> = {
  Electronic: {
    color: '#A78BFA',
    description: 'Synthesizers, modular rhythms, and nocturnal club architecture.',
    bpm: 124,
    energy: 0.78,
    valence: 0.58,
    acousticness: 0.12,
  },
  Ambient: {
    color: '#38BDF8',
    description: 'Expansive textures, atmospheric drones, and meditative soundscapes.',
    bpm: 78,
    energy: 0.25,
    valence: 0.42,
    acousticness: 0.55,
  },
  Classical: {
    color: '#F59E0B',
    description: 'Orchestral masterworks, chamber pieces, and solo piano repertoire.',
    bpm: 92,
    energy: 0.35,
    valence: 0.48,
    acousticness: 0.94,
  },
  Jazz: {
    color: '#EC4899',
    description: 'Improvisation, warm brass, late-night trios, and classic swing.',
    bpm: 112,
    energy: 0.52,
    valence: 0.64,
    acousticness: 0.76,
  },
  Rock: {
    color: '#EF4444',
    description: 'Driven guitars, indie anthems, and raw live studio energy.',
    bpm: 128,
    energy: 0.84,
    valence: 0.62,
    acousticness: 0.18,
  },
  'Hip-Hop': {
    color: '#10B981',
    description: 'Boom-bap percussion, instrumental beats, and lyricism.',
    bpm: 94,
    energy: 0.72,
    valence: 0.6,
    acousticness: 0.2,
  },
  Folk: {
    color: '#D97706',
    description: 'Acoustic storytelling, fingerpicked guitar, and intimate vocals.',
    bpm: 102,
    energy: 0.38,
    valence: 0.56,
    acousticness: 0.88,
  },
  'Lo-Fi': {
    color: '#8B5CF6',
    description: 'Warm vinyl crackle, dusty drums, and late-night focus beats.',
    bpm: 84,
    energy: 0.4,
    valence: 0.5,
    acousticness: 0.45,
  },
  Synthwave: {
    color: '#F43F5E',
    description: 'Neon arpeggios, retro analog pads, and midnight highway drives.',
    bpm: 118,
    energy: 0.8,
    valence: 0.65,
    acousticness: 0.08,
  },
  World: {
    color: '#14B8A6',
    description: 'Global rhythms, dub grooves, and cross-cultural instrumentation.',
    bpm: 108,
    energy: 0.65,
    valence: 0.74,
    acousticness: 0.52,
  },
};

@Injectable()
export class IngestionService {
  private readonly logger = new Logger(IngestionService.name);
  private readonly providers: Map<string, MusicProviderAdapter>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly internetArchive: InternetArchiveProvider,
    private readonly jamendo: JamendoProvider,
    private readonly musicBrainz: MusicBrainzProvider,
  ) {
    this.providers = new Map<string, MusicProviderAdapter>([
      [this.internetArchive.providerKey, this.internetArchive],
      [this.jamendo.providerKey, this.jamendo],
    ]);
  }

  async ensureMusicSources() {
    const definitions = [
      {
        name: 'Internet Archive',
        providerKey: 'internet_archive',
        apiBaseUrl: 'https://archive.org',
        isEnabled: this.internetArchive.isConfigured(),
        attributionTemplate: '"{title}" by {artist} via Internet Archive ({license})',
        licenseDefault: 'Creative Commons / Public Domain',
      },
      {
        name: 'Jamendo API v3.0',
        providerKey: 'jamendo',
        apiBaseUrl: 'https://api.jamendo.com/v3.0',
        isEnabled: this.jamendo.isConfigured(),
        attributionTemplate: '"{title}" by {artist} via Jamendo ({license})',
        licenseDefault: 'Creative Commons (Jamendo)',
      },
      {
        name: 'MusicBrainz & Cover Art Archive',
        providerKey: 'musicbrainz',
        apiBaseUrl: 'https://musicbrainz.org/ws/2',
        isEnabled: true,
        attributionTemplate: 'Metadata enriched via MusicBrainz & Cover Art Archive',
        licenseDefault: 'CC0 Metadata',
      },
      {
        name: 'SONORA Artist Uploads',
        providerKey: 'artist_upload',
        apiBaseUrl: 'internal://storage',
        isEnabled: true,
        attributionTemplate: 'Original upload authorized by {artist} on SONORA',
        licenseDefault: 'Direct Artist License',
      },
    ];

    for (const def of definitions) {
      await this.prisma.musicSource.upsert({
        where: { providerKey: def.providerKey },
        update: { isEnabled: def.isEnabled },
        create: def,
      });
    }
  }

  async runIngestion(params?: {
    providerKey?: string;
    limit?: number;
    genres?: string[];
  }) {
    await this.ensureMusicSources();

    const targetKeys = params?.providerKey
      ? [params.providerKey]
      : Array.from(this.providers.keys()).filter((k) => this.providers.get(k)?.isConfigured());

    const jobResults = [];

    for (const key of targetKeys) {
      const adapter = this.providers.get(key);
      if (!adapter || !adapter.isConfigured()) continue;

      const source = await this.prisma.musicSource.findUnique({
        where: { providerKey: key },
      });
      if (!source) continue;

      const job = await this.prisma.ingestionJob.create({
        data: {
          sourceId: source.id,
          status: IngestionStatus.RUNNING,
        },
      });

      try {
        const fetched = await adapter.fetchTracks({
          limit: params?.limit ?? 240,
          genres: params?.genres,
        });

        const stats = await this.upsertTracks(fetched);

        const completed = await this.prisma.ingestionJob.update({
          where: { id: job.id },
          data: {
            status: IngestionStatus.COMPLETED,
            tracksImported: stats.imported,
            tracksUpdated: stats.updated,
            tracksFailed: stats.failed,
            logSummary: `Fetched ${fetched.length} items from ${adapter.displayName}. Imported ${stats.imported}, updated ${stats.updated}, failed ${stats.failed}.`,
            completedAt: new Date(),
          },
        });

        await this.prisma.musicSource.update({
          where: { id: source.id },
          data: { lastSyncAt: new Date() },
        });

        jobResults.push(completed);
      } catch (err) {
        const failedJob = await this.prisma.ingestionJob.update({
          where: { id: job.id },
          data: {
            status: IngestionStatus.FAILED,
            logSummary: `Ingestion failed: ${(err as Error).message}`,
            completedAt: new Date(),
          },
        });
        jobResults.push(failedJob);
      }
    }

    return jobResults;
  }

  private deterministicHashFloat(seed: string, min: number, max: number): number {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const norm = ((h >>> 0) % 1000) / 1000;
    return Number((min + norm * (max - min)).toFixed(3));
  }

  async upsertTracks(items: IngestedTrackInput[]) {
    let imported = 0;
    let updated = 0;
    let failed = 0;

    // Pre-ensure genres
    const genreMap = new Map<string, string>();
    for (const [name, meta] of Object.entries(GENRE_META)) {
      const genre = await this.prisma.genre.upsert({
        where: { name },
        update: {},
        create: {
          name,
          slug: slugify(name),
          color: meta.color,
          description: meta.description,
        },
      });
      genreMap.set(name.toLowerCase(), genre.id);
    }

    for (const item of items) {
      try {
        // 1. Upsert Artist
        const artistSourceId =
          item.artistSourceId ||
          `${item.sourceProvider}_artist_${slugify(item.artistName)}`;
        let artist = await this.prisma.artist.findUnique({
          where: {
            sourceProvider_sourceId: {
              sourceProvider: item.sourceProvider,
              sourceId: artistSourceId,
            },
          },
        });

        if (!artist) {
          const baseSlug = slugify(item.artistName);
          const slugExists = await this.prisma.artist.findUnique({ where: { slug: baseSlug } });
          artist = await this.prisma.artist.create({
            data: {
              name: item.artistName,
              slug: slugExists ? slugify(item.artistName, true) : baseSlug,
              bio: item.artistBio || `${item.artistName} — independent artist on SONORA.`,
              imageUrl: item.artistImageUrl || item.coverUrl || null,
              coverUrl: item.albumCoverUrl || item.coverUrl || null,
              verified: true,
              monthlyListeners: Math.floor(
                this.deterministicHashFloat(item.artistName, 1200, 185000),
              ),
              sourceProvider: item.sourceProvider,
              sourceId: artistSourceId,
            },
          });
        }

        // 2. Upsert Album
        let albumId: string | null = null;
        if (item.albumTitle) {
          const albumSourceId =
            item.albumSourceId ||
            `${item.sourceProvider}_album_${slugify(item.artistName + '-' + item.albumTitle)}`;
          let album = await this.prisma.album.findUnique({
            where: {
              sourceProvider_sourceId: {
                sourceProvider: item.sourceProvider,
                sourceId: albumSourceId,
              },
            },
          });

          if (!album) {
            const baseSlug = slugify(`${item.albumTitle}-${item.artistName}`);
            const slugExists = await this.prisma.album.findUnique({ where: { slug: baseSlug } });
            album = await this.prisma.album.create({
              data: {
                title: item.albumTitle,
                slug: slugExists ? slugify(item.albumTitle, true) : baseSlug,
                artistId: artist.id,
                releaseDate: item.albumReleaseDate || item.releaseDate || new Date('2022-01-01'),
                coverUrl: item.albumCoverUrl || item.coverUrl || null,
                status: ContentStatus.PUBLISHED,
                sourceProvider: item.sourceProvider,
                sourceId: albumSourceId,
              },
            });
          }
          albumId = album.id;
        }

        // 3. Audio feature defaults from primary genre
        const primaryGenreName = item.genres[0] || 'Electronic';
        const gm = GENRE_META[primaryGenreName] || GENRE_META.Electronic;
        const energy =
          item.energy ??
          Math.min(0.98, Math.max(0.05, gm.energy + this.deterministicHashFloat(item.sourceId + 'e', -0.15, 0.15)));
        const valence =
          item.valence ??
          Math.min(0.98, Math.max(0.05, gm.valence + this.deterministicHashFloat(item.sourceId + 'v', -0.15, 0.15)));
        const acousticness =
          item.acousticness ??
          Math.min(0.98, Math.max(0.02, gm.acousticness + this.deterministicHashFloat(item.sourceId + 'a', -0.1, 0.1)));
        const bpm =
          item.bpm ??
          Math.round(gm.bpm + this.deterministicHashFloat(item.sourceId + 'b', -12, 12));

        // 4. Upsert Track
        const existingTrack = await this.prisma.track.findUnique({
          where: {
            sourceProvider_sourceId: {
              sourceProvider: item.sourceProvider,
              sourceId: item.sourceId,
            },
          },
        });

        let trackId: string;
        if (existingTrack) {
          await this.prisma.track.update({
            where: { id: existingTrack.id },
            data: {
              title: item.title,
              duration: item.duration,
              coverUrl: item.coverUrl || existingTrack.coverUrl,
              audioUrl: item.audioUrl,
              licenseType: item.licenseType,
              licenseUrl: item.licenseUrl,
              attribution: item.attribution,
            },
          });
          trackId = existingTrack.id;
          updated++;
        } else {
          const created = await this.prisma.track.create({
            data: {
              title: item.title,
              slug: slugify(`${item.title}-${item.artistName}`, true),
              artistId: artist.id,
              albumId,
              duration: item.duration,
              trackNumber: item.trackNumber ?? 1,
              releaseDate: item.releaseDate || item.albumReleaseDate || new Date('2022-01-01'),
              coverUrl: item.coverUrl || null,
              audioUrl: item.audioUrl,
              mimeType: item.mimeType || 'audio/mpeg',
              sourceProvider: item.sourceProvider,
              sourceId: item.sourceId,
              licenseType: item.licenseType,
              licenseUrl: item.licenseUrl || null,
              attribution: item.attribution,
              explicit: item.explicit ?? false,
              playCount: Math.floor(this.deterministicHashFloat(item.sourceId + 'p', 120, 48000)),
              status: ContentStatus.PUBLISHED,
              bpm,
              energy,
              valence,
              acousticness,
            },
          });
          trackId = created.id;
          imported++;
        }

        // 5. Link Genres
        for (const gName of item.genres) {
          let gId = genreMap.get(gName.toLowerCase());
          if (!gId) {
            const g = await this.prisma.genre.upsert({
              where: { name: gName },
              update: {},
              create: { name: gName, slug: slugify(gName), color: '#A78BFA' },
            });
            gId = g.id;
            genreMap.set(gName.toLowerCase(), gId);
          }
          await this.prisma.trackGenre.upsert({
            where: { trackId_genreId: { trackId, genreId: gId } },
            update: {},
            create: { trackId, genreId: gId },
          });
        }
      } catch (err) {
        failed++;
        this.logger.debug(`Failed to upsert track "${item.title}": ${(err as Error).message}`);
      }
    }

    return { imported, updated, failed };
  }

  async enrichWithMusicBrainz(limit = 10) {
    const artists = await this.prisma.artist.findMany({
      where: { musicBrainzId: null },
      take: limit,
      include: { albums: { take: 1 } },
    });

    let enriched = 0;
    for (const artist of artists) {
      const info = await this.musicBrainz.enrichArtistAndCover(
        artist.name,
        artist.albums[0]?.title,
      );
      if (info.artistMbid || info.country) {
        await this.prisma.artist.update({
          where: { id: artist.id },
          data: {
            musicBrainzId: info.artistMbid ?? undefined,
            country: info.country ?? undefined,
          },
        });
        enriched++;
      }
      if (info.coverArtUrl && artist.albums[0]) {
        await this.prisma.album.update({
          where: { id: artist.albums[0].id },
          data: { coverUrl: info.coverArtUrl },
        });
      }
    }
    return { checked: artists.length, enriched };
  }
}
