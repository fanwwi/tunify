import {
  Injectable,
  BadRequestException,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ContentStatus, LyricsFormat, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { parseLrc } from './lyrics-parser.util';

const LANGUAGE_LABELS: Record<string, string> = {
  ky: 'Kyrgyz (Кыргызча)',
  kk: 'Kazakh (Қазақша)',
  ru: 'Russian (Русский)',
  en: 'English',
  uz: 'Uzbek',
  tg: 'Tajik',
  tr: 'Turkish',
  ko: 'Korean',
  ja: 'Japanese',
  es: 'Spanish',
  ar: 'Arabic',
  fr: 'French',
};

@Injectable()
export class LyricsService implements OnModuleInit {
  private readonly logger = new Logger(LyricsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit() {
    try {
      const promoted = await this.prisma.videoLyrics.updateMany({
        where: {
          status: { in: [ContentStatus.PENDING_APPROVAL, ContentStatus.DRAFT] },
        },
        data: { status: ContentStatus.PUBLISHED, reviewedAt: new Date() },
      });
      if (promoted.count > 0) {
        this.logger.log(`Auto-published ${promoted.count} previously pending lyrics`);
      }
    } catch (err) {
      this.logger.warn(`Skipping pending lyrics auto-publish: ${(err as Error).message}`);
    }
  }

  private cleanTrackQuery(raw?: string): string {
    if (!raw) return '';
    return raw
      .replace(/\s*[\(\[](official\s*(music\s*)?video|official\s*audio|lyric\s*video|lyrics|hd|4k|visualizer|mv|audio|video|explicit|clean|remastered)[^\)\]]*[\)\]]/gi, '')
      .replace(/\s*(ft\.|feat\.|featuring)\s+[^-\(\[]+/gi, '')
      .replace(/\s*-\s*Topic$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private async fetchFromLrcLib(videoId: string, title?: string, artist?: string) {
    const cleanTitle = this.cleanTrackQuery(title);
    const cleanArtist = this.cleanTrackQuery(artist);
    if (!cleanTitle) return null;

    try {
      const url = new URL('https://lrclib.net/api/search');
      url.searchParams.set('track_name', cleanTitle);
      if (cleanArtist) {
        url.searchParams.set('artist_name', cleanArtist);
      }

      const res = await fetch(url.toString(), {
        headers: {
          'User-Agent': 'TUNIFY/5.1 (https://sonora.app)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(2500),
      });

      if (!res.ok) return null;
      const items = (await res.json()) as Array<{
        id?: number;
        trackName?: string;
        artistName?: string;
        syncedLyrics?: string | null;
        plainLyrics?: string | null;
      }>;

      if (!Array.isArray(items) || items.length === 0) return null;

      // Prefer an entry with synced LRC lyrics, fallback to plain lyrics
      const best =
        items.find((i) => typeof i.syncedLyrics === 'string' && i.syncedLyrics.trim().length > 10) ||
        items.find((i) => typeof i.plainLyrics === 'string' && i.plainLyrics.trim().length > 10);

      if (!best) return null;

      if (best.syncedLyrics && best.syncedLyrics.trim().length > 10) {
        const synced = best.syncedLyrics.trim();
        const parsed = parseLrc(synced);
        return {
          id: `lrclib-${best.id || videoId}`,
          language: 'auto',
          label: 'Synced',
          format: parsed.hasWordTimings ? LyricsFormat.WORD_TIMED : LyricsFormat.LRC,
          content: synced,
          lines: parsed.lines,
          isTranslation: false,
          sourceProvider: 'lrclib',
          attribution: 'Synced lyrics via LRCLIB',
          licenseNote: null,
        };
      }

      if (best.plainLyrics && best.plainLyrics.trim().length > 10) {
        return {
          id: `lrclib-${best.id || videoId}`,
          language: 'auto',
          label: 'Lyrics',
          format: LyricsFormat.PLAIN,
          content: best.plainLyrics.trim(),
          lines: [],
          isTranslation: false,
          sourceProvider: 'lrclib',
          attribution: 'Lyrics via LRCLIB',
          licenseNote: null,
        };
      }

      return null;
    } catch (err) {
      this.logger.debug(`LRCLIB lookup skipped for ${videoId}: ${(err as Error).message}`);
      return null;
    }
  }

  /**
   * Returns published community/editorial lyrics for a YouTube videoId,
   * falling back to LRCLIB synced lyrics when no custom entry exists yet.
   */
  async getVideoLyrics(videoId: string, title?: string, artist?: string) {
    const entries = await this.prisma.videoLyrics.findMany({
      where: {
        videoId,
        status: { notIn: [ContentStatus.REJECTED, ContentStatus.ARCHIVED] },
      },
      orderBy: [{ isTranslation: 'asc' }, { updatedAt: 'desc' }],
    });

    const lyrics = entries.map((entry) => {
      let lines = Array.isArray(entry.linesJson) ? (entry.linesJson as unknown[]) : null;
      if ((!lines || lines.length === 0) && entry.content) {
        const reparsed = parseLrc(entry.content);
        if (reparsed.lines.length > 0) {
          lines = reparsed.lines;
        }
      }
      return {
        id: entry.id,
        language: entry.language,
        label: entry.label,
        format: entry.format,
        content: entry.content,
        lines: lines || [],
        isTranslation: entry.isTranslation,
        sourceProvider: entry.sourceProvider,
        attribution: entry.attribution,
        licenseNote: entry.licenseNote,
      };
    });

    // Auto-fetch synced LRC lyrics from open LRCLIB if no DB lyrics exist yet
    if (lyrics.length === 0 && title) {
      const autoEntry = await this.fetchFromLrcLib(videoId, title, artist);
      if (autoEntry) {
        lyrics.push(autoEntry);
      }
    }

    // Optional licensed Musixmatch connector ONLY if user configured MUSIXMATCH_API_KEY
    const musixmatchKey = this.config.get<string>('MUSIXMATCH_API_KEY', '').trim();
    if (lyrics.length === 0 && musixmatchKey && title && artist) {
      try {
        const url = new URL('https://api.musixmatch.com/ws/1.1/matcher.lyrics.get');
        url.searchParams.set('q_track', title);
        url.searchParams.set('q_artist', artist);
        url.searchParams.set('apikey', musixmatchKey);
        const res = await fetch(url.toString());
        if (res.ok) {
          const json = (await res.json()) as {
            message?: {
              body?: {
                lyrics?: {
                  lyrics_body?: string;
                  lyrics_copyright?: string;
                  lyrics_language?: string;
                };
              };
            };
          };
          const body = json.message?.body?.lyrics?.lyrics_body?.trim();
          if (body) {
            const lang = (json.message?.body?.lyrics?.lyrics_language || 'en').slice(0, 2);
            lyrics.push({
              id: `mxm-${videoId}`,
              language: lang,
              label: LANGUAGE_LABELS[lang] || lang.toUpperCase(),
              format: LyricsFormat.PLAIN,
              content: body,
              lines: [],
              isTranslation: false,
              sourceProvider: 'musixmatch_licensed',
              attribution:
                json.message?.body?.lyrics?.lyrics_copyright ||
                'Licensed lyrics provided via Musixmatch API',
              licenseNote: 'Commercial API license',
            });
          }
        }
      } catch (err) {
        this.logger.warn(`Licensed Musixmatch lookup failed: ${(err as Error).message}`);
      }
    }

    return {
      videoId,
      available: lyrics.length > 0,
      hasLyrics: lyrics.length > 0,
      supportedLanguages: [
        { code: 'ky', label: LANGUAGE_LABELS.ky },
        { code: 'kk', label: LANGUAGE_LABELS.kk },
        { code: 'ru', label: LANGUAGE_LABELS.ru },
        { code: 'en', label: LANGUAGE_LABELS.en },
      ],
      lyrics,
      unavailableReason:
        lyrics.length === 0
          ? 'No lyrics added for this track yet — anyone can add or update them.'
          : null,
    };
  }

  /**
   * Add or update LRC or plain lyrics — open to all users and published immediately
   * without requiring admin access or moderation approval.
   */
  async submitLyrics(
    user: AuthUser | null,
    videoId: string,
    dto: {
      entryId?: string;
      language: string;
      label?: string;
      format?: LyricsFormat;
      content: string;
      isTranslation?: boolean;
      titleHint?: string;
      artistHint?: string;
      licenseNote?: string;
    },
  ) {
    const content = dto.content.trim();
    if (content.length < 2) {
      throw new BadRequestException('Lyrics content is too short');
    }

    const lang = dto.language.trim().toLowerCase().slice(0, 8) || 'en';
    const isTranslation = Boolean(dto.isTranslation);
    const label = dto.label?.trim() || LANGUAGE_LABELS[lang] || lang.toUpperCase();
    const parsed = parseLrc(content);
    const detectedFormat: LyricsFormat =
      dto.format ||
      (parsed.hasWordTimings
        ? LyricsFormat.WORD_TIMED
        : parsed.lines.length > 0
          ? LyricsFormat.LRC
          : LyricsFormat.PLAIN);

    const actorId = user?.id ?? null;
    const status = ContentStatus.PUBLISHED;
    const attribution = dto.licenseNote?.trim() || 'Community lyrics on TUNIFY';
    const linesValue = parsed.lines.length
      ? (parsed.lines as unknown as Prisma.InputJsonValue)
      : Prisma.DbNull;

    let record;

    // If editing an existing DB entry (e.g. fixing its text or changing its language),
    // update that entry in place when no conflicting entry exists for the target key.
    const cleanEntryId = dto.entryId?.trim();
    const isRealDbId =
      Boolean(cleanEntryId) &&
      !cleanEntryId!.startsWith('lrclib-') &&
      !cleanEntryId!.startsWith('mxm-') &&
      !cleanEntryId!.startsWith('local-');

    if (isRealDbId) {
      const existingById = await this.prisma.videoLyrics.findFirst({
        where: { id: cleanEntryId, videoId },
      });

      if (existingById) {
        const conflicting = await this.prisma.videoLyrics.findUnique({
          where: {
            videoId_language_isTranslation: {
              videoId,
              language: lang,
              isTranslation,
            },
          },
        });

        if (!conflicting || conflicting.id === existingById.id) {
          record = await this.prisma.videoLyrics.update({
            where: { id: existingById.id },
            data: {
              language: lang,
              isTranslation,
              label,
              format: detectedFormat,
              content,
              titleHint: dto.titleHint ?? undefined,
              artistHint: dto.artistHint ?? undefined,
              licenseNote: dto.licenseNote ?? undefined,
              attribution,
              sourceProvider: 'community_published',
              linesJson: linesValue,
              status,
              submittedById: actorId,
              reviewedById: actorId,
              reviewedAt: new Date(),
            },
          });
        }
      }
    }

    if (!record) {
      record = await this.prisma.videoLyrics.upsert({
        where: {
          videoId_language_isTranslation: {
            videoId,
            language: lang,
            isTranslation,
          },
        },
        update: {
          label,
          format: detectedFormat,
          content,
          titleHint: dto.titleHint ?? undefined,
          artistHint: dto.artistHint ?? undefined,
          licenseNote: dto.licenseNote ?? undefined,
          attribution,
          sourceProvider: 'community_published',
          linesJson: linesValue,
          status,
          submittedById: actorId,
          reviewedById: actorId,
          reviewedAt: new Date(),
        },
        create: {
          videoId,
          titleHint: dto.titleHint ?? null,
          artistHint: dto.artistHint ?? null,
          language: lang,
          label,
          format: detectedFormat,
          content,
          linesJson: parsed.lines.length
            ? (parsed.lines as unknown as Prisma.InputJsonValue)
            : undefined,
          isTranslation,
          sourceProvider: 'community_published',
          attribution,
          licenseNote: dto.licenseNote ?? null,
          status,
          submittedById: actorId,
          reviewedById: actorId,
          reviewedAt: new Date(),
        },
      });
    }

    await this.audit.log({
      actorId: actorId ?? undefined,
      action: 'VIDEO_LYRICS_UPDATED',
      entityType: 'VideoLyrics',
      entityId: record.id,
      metadata: { videoId, language: lang, isTranslation, format: detectedFormat, status },
    });

    const payload = await this.getVideoLyrics(videoId, dto.titleHint, dto.artistHint);
    return {
      ...record,
      payload,
    };
  }
}
