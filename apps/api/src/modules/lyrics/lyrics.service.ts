import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ContentStatus, LyricsFormat, Prisma, Role } from '@prisma/client';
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
export class LyricsService {
  private readonly logger = new Logger(LyricsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Returns authorized/licensed lyrics for a YouTube videoId.
   * Supports Kyrgyz, Kazakh, Russian, English, translations & LRC timestamps.
   * Never scrapes copyrighted lyrics sites. Returns clear Lyrics Unavailable when none exist.
   */
  async getVideoLyrics(videoId: string, title?: string, artist?: string) {
    const entries = await this.prisma.videoLyrics.findMany({
      where: { videoId, status: ContentStatus.PUBLISHED },
      orderBy: [{ isTranslation: 'asc' }, { language: 'asc' }],
    });

    const lyrics = entries.map((entry) => {
      let lines = entry.linesJson as unknown[] | null;
      if (!lines && (entry.format === LyricsFormat.LRC || entry.format === LyricsFormat.WORD_TIMED)) {
        lines = parseLrc(entry.content).lines;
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
          ? 'Lyrics Unavailable — TUNIFY only displays licensed or rights-holder-authorized lyrics.'
          : null,
    };
  }

  /**
   * Submit authorized/licensed LRC or plain lyrics (Admins publish immediately;
   * verified contributors enter moderation queue).
   */
  async submitLyrics(
    user: AuthUser,
    videoId: string,
    dto: {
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
    if (content.length < 10) {
      throw new BadRequestException('Lyrics content is too short');
    }

    const lang = dto.language.trim().toLowerCase().slice(0, 8) || 'en';
    const label = dto.label?.trim() || LANGUAGE_LABELS[lang] || lang.toUpperCase();
    const parsed = parseLrc(content);
    const detectedFormat: LyricsFormat =
      dto.format ||
      (parsed.hasWordTimings
        ? LyricsFormat.WORD_TIMED
        : parsed.lines.length > 0
          ? LyricsFormat.LRC
          : LyricsFormat.PLAIN);

    const isAdmin = user.role === Role.ADMIN;
    const status = isAdmin ? ContentStatus.PUBLISHED : ContentStatus.PENDING_APPROVAL;

    const record = await this.prisma.videoLyrics.upsert({
      where: {
        videoId_language_isTranslation: {
          videoId,
          language: lang,
          isTranslation: Boolean(dto.isTranslation),
        },
      },
      update: {
        label,
        format: detectedFormat,
        content,
        titleHint: dto.titleHint ?? undefined,
        artistHint: dto.artistHint ?? undefined,
        licenseNote: dto.licenseNote ?? undefined,
        linesJson: parsed.lines.length
          ? (parsed.lines as unknown as Prisma.InputJsonValue)
          : Prisma.DbNull,
        status,
        submittedById: user.id,
        reviewedById: isAdmin ? user.id : null,
        reviewedAt: isAdmin ? new Date() : null,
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
        isTranslation: Boolean(dto.isTranslation),
        sourceProvider: isAdmin ? 'tunify_authorized' : 'community_pending_review',
        attribution:
          dto.licenseNote?.trim() ||
          (isAdmin
            ? 'Authorized lyrics published via TUNIFY Editorial'
            : 'Submitted for rights & licensing verification'),
        licenseNote: dto.licenseNote ?? null,
        status,
        submittedById: user.id,
        reviewedById: isAdmin ? user.id : null,
        reviewedAt: isAdmin ? new Date() : null,
      },
    });

    await this.audit.log({
      actorId: user.id,
      action: 'VIDEO_LYRICS_SUBMITTED',
      entityType: 'VideoLyrics',
      entityId: record.id,
      metadata: { videoId, language: lang, format: detectedFormat, status },
    });

    return record;
  }

  async listLyricsModerationQueue() {
    return this.prisma.videoLyrics.findMany({
      orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
      take: 60,
      include: {
        submittedBy: { select: { id: true, email: true } },
      },
    });
  }

  async reviewLyrics(
    adminId: string,
    lyricsId: string,
    dto: { decision: 'APPROVE' | 'REJECT'; reviewNotes?: string },
  ) {
    const existing = await this.prisma.videoLyrics.findUnique({ where: { id: lyricsId } });
    if (!existing) throw new NotFoundException('Lyrics submission not found');

    const status =
      dto.decision === 'APPROVE' ? ContentStatus.PUBLISHED : ContentStatus.REJECTED;

    const updated = await this.prisma.videoLyrics.update({
      where: { id: lyricsId },
      data: {
        status,
        reviewedById: adminId,
        reviewedAt: new Date(),
        reviewNotes: dto.reviewNotes ?? null,
      },
    });

    await this.audit.log({
      actorId: adminId,
      action: `ADMIN_LYRICS_${dto.decision}D`,
      entityType: 'VideoLyrics',
      entityId: lyricsId,
      metadata: { videoId: existing.videoId, reviewNotes: dto.reviewNotes },
    });

    return updated;
  }
}
