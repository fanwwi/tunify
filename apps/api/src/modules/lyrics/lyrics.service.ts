import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import {
  ContentStatus,
  LyricsFormat,
  Prisma,
  Role,
  SubtitleFormat,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { parseLrc, parseSubtitles } from './lyrics-parser.util';

const LANGUAGE_LABELS: Record<string, string> = {
  en: 'English',
  ru: 'Russian',
  ky: 'Kyrgyz',
  uz: 'Uzbek',
  tr: 'Turkish',
  ar: 'Arabic',
  ko: 'Korean',
  es: 'Spanish',
  ja: 'Japanese',
  fr: 'French',
};

@Injectable()
export class LyricsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getTrackLyricsAndSubtitles(trackId: string) {
    const track = await this.prisma.track.findUnique({
      where: { id: trackId },
      include: {
        artist: { select: { name: true } },
        lyricsEntries: {
          where: { status: ContentStatus.PUBLISHED },
          orderBy: [{ isTranslation: 'asc' }, { language: 'asc' }],
        },
        subtitles: {
          where: { status: ContentStatus.PUBLISHED },
          orderBy: { language: 'asc' },
        },
      },
    });
    if (!track) throw new NotFoundException('Track not found');

    const lyrics = track.lyricsEntries.map((entry) => {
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
      };
    });

    const subtitles = track.subtitles.map((sub) => ({
      id: sub.id,
      language: sub.language,
      label: sub.label,
      format: sub.format,
      content: sub.content,
      cues: parseSubtitles(sub.content),
      sourceProvider: sub.sourceProvider,
      attribution: sub.attribution,
    }));

    return {
      trackId: track.id,
      title: track.title,
      artistName: track.artist.name,
      videoProvider: track.videoProvider,
      videoId: track.videoId,
      videoEmbedUrl: track.videoEmbedUrl,
      hasLyrics: lyrics.length > 0,
      hasSubtitles: subtitles.length > 0,
      lyrics,
      subtitles,
    };
  }

  async submitLyrics(
    user: AuthUser,
    trackId: string,
    dto: {
      language: string;
      label?: string;
      format?: LyricsFormat;
      content: string;
      isTranslation?: boolean;
    },
  ) {
    const track = await this.prisma.track.findUnique({
      where: { id: trackId },
      include: { artist: true },
    });
    if (!track) throw new NotFoundException('Track not found');

    const isOwnerArtist = track.artist.userId && track.artist.userId === user.id;
    const isAdmin = user.role === Role.ADMIN;
    if (!isOwnerArtist && !isAdmin) {
      throw new ForbiddenException(
        'Only the verified rights-holding artist or an administrator may submit lyrics',
      );
    }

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

    const status = isAdmin ? ContentStatus.PUBLISHED : ContentStatus.PENDING_APPROVAL;

    const record = await this.prisma.trackLyrics.upsert({
      where: {
        trackId_language_isTranslation: {
          trackId,
          language: lang,
          isTranslation: Boolean(dto.isTranslation),
        },
      },
      update: {
        label,
        format: detectedFormat,
        content,
        linesJson: parsed.lines.length
          ? (parsed.lines as unknown as Prisma.InputJsonValue)
          : Prisma.DbNull,
        status,
        submittedById: user.id,
        reviewedById: isAdmin ? user.id : null,
        reviewedAt: isAdmin ? new Date() : null,
      },
      create: {
        trackId,
        language: lang,
        label,
        format: detectedFormat,
        content,
        linesJson: parsed.lines.length
          ? (parsed.lines as unknown as Prisma.InputJsonValue)
          : undefined,
        isTranslation: Boolean(dto.isTranslation),
        sourceProvider: isAdmin ? 'sonora_editorial' : 'artist_studio',
        attribution: isAdmin
          ? 'Authorized lyrics published by SONORA Editorial'
          : `Authorized lyrics submitted by ${track.artist.name}`,
        status,
        submittedById: user.id,
        reviewedById: isAdmin ? user.id : null,
        reviewedAt: isAdmin ? new Date() : null,
      },
    });

    if (status === ContentStatus.PUBLISHED) {
      await this.prisma.track.update({
        where: { id: trackId },
        data: { hasLyrics: true },
      });
    }

    await this.audit.log({
      actorId: user.id,
      action: 'LYRICS_SUBMITTED',
      entityType: 'TrackLyrics',
      entityId: record.id,
      metadata: { trackId, language: lang, format: detectedFormat, status },
    });

    return record;
  }

  async submitSubtitle(
    user: AuthUser,
    trackId: string,
    dto: {
      language: string;
      label?: string;
      format?: SubtitleFormat;
      content: string;
    },
  ) {
    const track = await this.prisma.track.findUnique({
      where: { id: trackId },
      include: { artist: true },
    });
    if (!track) throw new NotFoundException('Track not found');

    const isOwnerArtist = track.artist.userId && track.artist.userId === user.id;
    const isAdmin = user.role === Role.ADMIN;
    if (!isOwnerArtist && !isAdmin) {
      throw new ForbiddenException(
        'Only the track artist or an administrator may upload subtitles',
      );
    }

    const cues = parseSubtitles(dto.content);
    if (cues.length === 0) {
      throw new BadRequestException(
        'No valid WebVTT or SRT subtitle cues detected. Ensure timestamps use 00:00:01.000 --> 00:00:05.000 format.',
      );
    }

    const lang = dto.language.trim().toLowerCase().slice(0, 8) || 'en';
    const label = dto.label?.trim() || LANGUAGE_LABELS[lang] || lang.toUpperCase();
    const format =
      dto.format || (dto.content.trim().startsWith('WEBVTT') ? SubtitleFormat.VTT : SubtitleFormat.SRT);
    const status = isAdmin ? ContentStatus.PUBLISHED : ContentStatus.PENDING_APPROVAL;

    const record = await this.prisma.trackSubtitle.upsert({
      where: { trackId_language: { trackId, language: lang } },
      update: { label, format, content: dto.content.trim(), status, submittedById: user.id },
      create: {
        trackId,
        language: lang,
        label,
        format,
        content: dto.content.trim(),
        sourceProvider: isAdmin ? 'sonora_editorial' : 'artist_studio',
        attribution: `Authorized ${format} subtitles (${label})`,
        status,
        submittedById: user.id,
      },
    });

    if (status === ContentStatus.PUBLISHED) {
      await this.prisma.track.update({
        where: { id: trackId },
        data: { hasSubtitles: true },
      });
    }

    return { ...record, cueCount: cues.length };
  }

  async listLyricsModerationQueue() {
    return this.prisma.trackLyrics.findMany({
      orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
      take: 60,
      include: {
        track: {
          select: { id: true, title: true, artist: { select: { name: true } } },
        },
        submittedBy: { select: { id: true, email: true } },
      },
    });
  }

  async reviewLyrics(
    adminId: string,
    lyricsId: string,
    dto: { decision: 'APPROVE' | 'REJECT'; reviewNotes?: string },
  ) {
    const existing = await this.prisma.trackLyrics.findUnique({ where: { id: lyricsId } });
    if (!existing) throw new NotFoundException('Lyrics submission not found');

    const status =
      dto.decision === 'APPROVE' ? ContentStatus.PUBLISHED : ContentStatus.REJECTED;

    const updated = await this.prisma.trackLyrics.update({
      where: { id: lyricsId },
      data: {
        status,
        reviewedById: adminId,
        reviewedAt: new Date(),
        reviewNotes: dto.reviewNotes ?? null,
      },
    });

    if (status === ContentStatus.PUBLISHED) {
      await this.prisma.track.update({
        where: { id: existing.trackId },
        data: { hasLyrics: true },
      });
    }

    await this.audit.log({
      actorId: adminId,
      action: `ADMIN_LYRICS_${dto.decision}D`,
      entityType: 'TrackLyrics',
      entityId: lyricsId,
      metadata: { trackId: existing.trackId, reviewNotes: dto.reviewNotes },
    });

    return updated;
  }
}
