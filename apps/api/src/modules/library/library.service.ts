import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export const TRACK_INCLUDE = {
  artist: {
    select: { id: true, name: true, slug: true, imageUrl: true, verified: true },
  },
  album: {
    select: { id: true, title: true, slug: true, coverUrl: true, releaseDate: true },
  },
  genres: {
    include: { genre: { select: { id: true, name: true, slug: true, color: true } } },
  },
} as const;

@Injectable()
export class LibraryService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(userId: string) {
    const [likedCount, ownPlaylists, followedPlaylists, followedArtists] = await Promise.all([
      this.prisma.likedTrack.count({ where: { userId } }),
      this.prisma.playlist.findMany({
        where: { ownerId: userId },
        orderBy: { updatedAt: 'desc' },
        include: {
          owner: { select: { id: true, profile: { select: { username: true, displayName: true } } } },
          _count: { select: { tracks: true, followers: true } },
        },
      }),
      this.prisma.playlistFollower.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        include: {
          playlist: {
            include: {
              owner: { select: { id: true, profile: { select: { username: true, displayName: true } } } },
              _count: { select: { tracks: true, followers: true } },
            },
          },
        },
      }),
      this.prisma.artistFollower.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        include: {
          artist: {
            include: { _count: { select: { followers: true, tracks: true, albums: true } } },
          },
        },
      }),
    ]);

    return {
      likedCount,
      ownPlaylists,
      followedPlaylists: followedPlaylists.map((fp) => fp.playlist),
      followedArtists: followedArtists.map((fa) => fa.artist),
    };
  }

  async getLikedTracks(userId: string, page = 1, limit = 50) {
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      this.prisma.likedTrack.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: { track: { include: TRACK_INCLUDE } },
      }),
      this.prisma.likedTrack.count({ where: { userId } }),
    ]);

    return {
      items: items.map((i) => ({ ...i.track, likedAt: i.createdAt, isLiked: true })),
      total,
      page,
      limit,
    };
  }

  async getLikedIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.likedTrack.findMany({
      where: { userId },
      select: { trackId: true },
    });
    return rows.map((r) => r.trackId);
  }

  async toggleLikeTrack(userId: string, trackId: string) {
    const track = await this.prisma.track.findUnique({ where: { id: trackId } });
    if (!track) throw new NotFoundException('Track not found');

    const existing = await this.prisma.likedTrack.findUnique({
      where: { userId_trackId: { userId, trackId } },
    });

    if (existing) {
      await this.prisma.likedTrack.delete({ where: { id: existing.id } });
      return { liked: false, trackId };
    }

    await this.prisma.likedTrack.create({ data: { userId, trackId } });
    return { liked: true, trackId };
  }
}
