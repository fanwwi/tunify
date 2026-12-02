import { Injectable } from '@nestjs/common';
import { VideoContentType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../cache/cache.service';
import { CacheInvalidatorService } from '../../cache/cache-invalidator.service';
import { CACHE_TTL, UserCacheKeys } from '../../cache/cache.constants';
import { YouTubeService } from '../youtube/youtube.service';
import { YouTubeMusicItem } from '../youtube/youtube.types';

export interface SaveSongRefDto {
  videoId: string;
  title?: string;
  artist?: string;
  channelId?: string;
  channelTitle?: string;
  thumbnailUrl?: string;
  durationSec?: number;
  genre?: string;
  countryCode?: string;
  language?: string;
  contentType?: VideoContentType;
  verifiedOfficial?: boolean;
}

@Injectable()
export class LibraryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly youtube: YouTubeService,
    private readonly cache: CacheService,
    private readonly invalidator: CacheInvalidatorService,
  ) {}

  private mapFavoriteSongToMusicItem(fav: {
    videoId: string;
    titleRef: string;
    artistRef: string;
    channelId: string | null;
    channelTitle: string | null;
    thumbnailUrl: string | null;
    durationSec: number;
    genre: string | null;
    countryCode: string | null;
    language: string | null;
    contentType: VideoContentType;
    verifiedOfficial: boolean;
    metadataRefreshedAt: Date;
    createdAt: Date;
  }): YouTubeMusicItem & { likedAt: Date; isLiked: boolean } {
    return {
      videoId: fav.videoId,
      title: fav.titleRef,
      rawTitle: fav.titleRef,
      artist: fav.artistRef,
      channelId: fav.channelId || '',
      channelTitle: fav.channelTitle || fav.artistRef,
      thumbnailUrl:
        fav.thumbnailUrl || `https://i.ytimg.com/vi/${fav.videoId}/hqdefault.jpg`,
      durationSec: fav.durationSec,
      publishedAt: fav.createdAt.toISOString(),
      contentType: fav.contentType,
      contentTypeLabel: fav.contentType.replace(/_/g, ' '),
      verifiedOfficial: fav.verifiedOfficial,
      availability: 'AVAILABLE',
      embeddable: true,
      youtubeUrl: `https://www.youtube.com/watch?v=${fav.videoId}`,
      genre: fav.genre,
      countryCode: fav.countryCode,
      language: fav.language,
      metadataFetchedAt: fav.metadataRefreshedAt.toISOString(),
      likedAt: fav.createdAt,
      isLiked: true,
    };
  }

  async getOverview(userId: string) {
    const { value } = await this.cache.getOrSet({
      key: UserCacheKeys.libraryOverview(userId),
      namespace: 'user',
      ttlSeconds: CACHE_TTL.USER_PLAYLISTS,
      loader: async () => {
        const [
          favoriteSongsCount,
          favoriteArtists,
          favoriteAlbums,
          ownPlaylists,
          followedPlaylists,
          recentlyPlayedCount,
        ] = await Promise.all([
          this.prisma.favoriteSong.count({ where: { userId } }),
          this.prisma.favoriteArtist.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
            take: 40,
          }),
          this.prisma.favoriteAlbum.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
            take: 40,
          }),
          this.prisma.playlist.findMany({
            where: { ownerId: userId },
            orderBy: { updatedAt: 'desc' },
            include: {
              owner: { select: { id: true, profile: { select: { username: true, displayName: true } } } },
              _count: { select: { items: true, followers: true } },
            },
          }),
          this.prisma.playlistFollower.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
            include: {
              playlist: {
                include: {
                  owner: { select: { id: true, profile: { select: { username: true, displayName: true } } } },
                  _count: { select: { items: true, followers: true } },
                },
              },
            },
          }),
          this.prisma.recentlyPlayed.count({ where: { userId } }),
        ]);

        return {
          likedCount: favoriteSongsCount,
          recentlyPlayedCount,
          ownPlaylists,
          followedPlaylists: followedPlaylists.map((fp) => fp.playlist),
          favoriteArtists,
          favoriteAlbums,
        };
      },
    });
    return value;
  }

  async getFavoriteSongs(userId: string, page = 1, limit = 50) {
    const { value } = await this.cache.getOrSet({
      key: UserCacheKeys.favoriteSongs(userId, page, limit),
      namespace: 'user',
      ttlSeconds: CACHE_TTL.USER_FAVORITES,
      loader: async () => {
        const skip = (page - 1) * limit;
        const [rows, total] = await Promise.all([
          this.prisma.favoriteSong.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
            skip,
            take: limit,
          }),
          this.prisma.favoriteSong.count({ where: { userId } }),
        ]);

        // Refresh stale YouTube metadata (> 24h) in a single batched 1-unit videos.list call if configured
        const staleThreshold = Date.now() - 24 * 60 * 60 * 1000;
        const staleIds = rows
          .filter((r) => r.metadataRefreshedAt.getTime() < staleThreshold)
          .map((r) => r.videoId);

        if (staleIds.length > 0 && this.youtube.isConfigured()) {
          const fresh = await this.youtube.getVideosByIds(staleIds);
          const freshMap = new Map(fresh.map((f) => [f.videoId, f]));
          for (const row of rows) {
            const live = freshMap.get(row.videoId);
            if (live) {
              row.titleRef = live.title;
              row.artistRef = live.artist;
              row.thumbnailUrl = live.thumbnailUrl;
              row.durationSec = live.durationSec || row.durationSec;
              row.metadataRefreshedAt = new Date();
              this.prisma.favoriteSong
                .update({
                  where: { id: row.id },
                  data: {
                    titleRef: live.title,
                    artistRef: live.artist,
                    thumbnailUrl: live.thumbnailUrl,
                    durationSec: live.durationSec || row.durationSec,
                    metadataRefreshedAt: new Date(),
                  },
                })
                .catch(() => {});
            }
          }
        }

        return {
          items: rows.map((r) => this.mapFavoriteSongToMusicItem(r)),
          total,
          page,
          limit,
        };
      },
    });
    return value;
  }

  async getLikedIds(userId: string): Promise<string[]> {
    const { value } = await this.cache.getOrSet({
      key: UserCacheKeys.favoriteIds(userId),
      namespace: 'user',
      ttlSeconds: CACHE_TTL.USER_FAVORITES,
      loader: async () => {
        const rows = await this.prisma.favoriteSong.findMany({
          where: { userId },
          select: { videoId: true },
        });
        return rows.map((r) => r.videoId);
      },
    });
    return value;
  }

  async toggleFavoriteSong(userId: string, videoId: string, meta?: SaveSongRefDto) {
    const existing = await this.prisma.favoriteSong.findUnique({
      where: { userId_videoId: { userId, videoId } },
    });

    if (existing) {
      await this.prisma.favoriteSong.delete({ where: { id: existing.id } });
      await this.invalidator.onFavoriteChanged(userId);
      return { liked: false, videoId };
    }

    let titleRef = meta?.title?.trim();
    let artistRef = meta?.artist?.trim();
    let channelId = meta?.channelId ?? null;
    let channelTitle = meta?.channelTitle ?? null;
    let thumbnailUrl = meta?.thumbnailUrl ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    let durationSec = meta?.durationSec ?? 0;
    let contentType = meta?.contentType ?? VideoContentType.OTHER;
    let verifiedOfficial = Boolean(meta?.verifiedOfficial);

    if ((!titleRef || !artistRef) && this.youtube.isConfigured()) {
      const [live] = await this.youtube.getVideosByIds([videoId]);
      if (live) {
        titleRef = titleRef || live.title;
        artistRef = artistRef || live.artist;
        channelId = channelId || live.channelId;
        channelTitle = channelTitle || live.channelTitle;
        thumbnailUrl = live.thumbnailUrl;
        durationSec = live.durationSec;
        contentType = live.contentType;
        verifiedOfficial = live.verifiedOfficial;
      }
    }

    await this.prisma.favoriteSong.create({
      data: {
        userId,
        videoId,
        titleRef: titleRef || 'YouTube Track',
        artistRef: artistRef || 'Unknown Artist',
        channelId,
        channelTitle,
        thumbnailUrl,
        durationSec,
        genre: meta?.genre ?? null,
        countryCode: meta?.countryCode ?? null,
        language: meta?.language ?? null,
        contentType,
        verifiedOfficial,
      },
    });

    await this.invalidator.onFavoriteChanged(userId);
    return { liked: true, videoId };
  }

  async toggleFavoriteArtist(
    userId: string,
    dto: {
      channelId: string;
      artistName: string;
      thumbnailUrl?: string;
      countryCode?: string;
      genres?: string[];
    },
  ) {
    const existing = await this.prisma.favoriteArtist.findUnique({
      where: { userId_channelId: { userId, channelId: dto.channelId } },
    });
    if (existing) {
      await this.prisma.favoriteArtist.delete({ where: { id: existing.id } });
      await this.invalidator.onFavoriteChanged(userId);
      return { following: false, channelId: dto.channelId };
    }

    const created = await this.prisma.favoriteArtist.create({
      data: {
        userId,
        channelId: dto.channelId,
        artistName: dto.artistName.trim(),
        thumbnailUrl: dto.thumbnailUrl ?? null,
        countryCode: dto.countryCode ?? null,
        genres: dto.genres ?? [],
      },
    });
    await this.invalidator.onFavoriteChanged(userId);
    return { following: true, artist: created };
  }

  async toggleFavoriteAlbum(
    userId: string,
    dto: {
      albumKey: string;
      title: string;
      artistName: string;
      channelId?: string;
      thumbnailUrl?: string;
      releaseYear?: string;
      videoIds?: string[];
    },
  ) {
    const existing = await this.prisma.favoriteAlbum.findUnique({
      where: { userId_albumKey: { userId, albumKey: dto.albumKey } },
    });
    if (existing) {
      await this.prisma.favoriteAlbum.delete({ where: { id: existing.id } });
      await this.invalidator.onFavoriteChanged(userId);
      return { saved: false, albumKey: dto.albumKey };
    }

    const created = await this.prisma.favoriteAlbum.create({
      data: {
        userId,
        albumKey: dto.albumKey,
        title: dto.title.trim(),
        artistName: dto.artistName.trim(),
        channelId: dto.channelId ?? null,
        thumbnailUrl: dto.thumbnailUrl ?? null,
        releaseYear: dto.releaseYear ?? null,
        videoIds: dto.videoIds ?? [],
      },
    });
    await this.invalidator.onFavoriteChanged(userId);
    return { saved: true, album: created };
  }
}
