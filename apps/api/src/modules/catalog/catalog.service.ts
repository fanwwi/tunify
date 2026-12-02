import { Injectable, NotFoundException } from '@nestjs/common';
import { AlbumType, ContentStatus, PlaybackAvailability } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../cache/cache.service';
import { RecommendationsService } from '../recommendations/recommendations.service';
import { PlaybackService } from '../playback/playback.service';
import { TRACK_INCLUDE } from '../library/library.service';

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly recommendations: RecommendationsService,
    private readonly playback: PlaybackService,
  ) {}

  async getHomeFeed(userId?: string) {
    const [
      trendingTracks,
      fullStreamTracks,
      popularAlbums,
      newReleases,
      popularGenres,
      editorialPlaylists,
      moodPlaylists,
      dailyMixes,
      recommendedArtists,
      popularArtists,
    ] = await Promise.all([
      this.prisma.track.findMany({
        where: { status: ContentStatus.PUBLISHED },
        orderBy: [{ popularity: 'desc' }, { playCount: 'desc' }],
        take: 14,
        include: TRACK_INCLUDE,
      }),
      this.prisma.track.findMany({
        where: {
          status: ContentStatus.PUBLISHED,
          playbackAvailability: { in: [PlaybackAvailability.FULL_TRACK, PlaybackAvailability.FULL_STREAM] },
          duration: { gte: 90 },
        },
        orderBy: [{ popularity: 'desc' }, { playCount: 'desc' }],
        take: 12,
        include: TRACK_INCLUDE,
      }),
      this.prisma.album.findMany({
        where: { status: ContentStatus.PUBLISHED },
        orderBy: [{ popularity: 'desc' }, { tracks: { _count: 'desc' } }],
        take: 12,
        include: {
          artist: { select: { id: true, name: true, slug: true, verified: true } },
          _count: { select: { tracks: true } },
        },
      }),
      this.prisma.album.findMany({
        where: { status: ContentStatus.PUBLISHED, releaseDate: { not: null } },
        orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }],
        take: 12,
        include: {
          artist: { select: { id: true, name: true, slug: true, verified: true } },
          _count: { select: { tracks: true } },
        },
      }),
      this.prisma.genre.findMany({
        orderBy: { tracks: { _count: 'desc' } },
        take: 12,
        include: { _count: { select: { tracks: true } } },
      }),
      this.prisma.playlist.findMany({
        where: { isPublic: true, isEditorial: true, mood: null },
        orderBy: { updatedAt: 'desc' },
        take: 8,
        include: {
          owner: { select: { id: true, profile: { select: { username: true, displayName: true } } } },
          _count: { select: { tracks: true, followers: true } },
        },
      }),
      this.prisma.playlist.findMany({
        where: { isPublic: true, mood: { not: null } },
        orderBy: { title: 'asc' },
        take: 10,
        include: {
          owner: { select: { id: true, profile: { select: { username: true, displayName: true } } } },
          _count: { select: { tracks: true, followers: true } },
        },
      }),
      this.recommendations.getDailyMixes(userId),
      this.recommendations.getRecommendedArtists(userId, 12),
      this.prisma.artist.findMany({
        orderBy: [{ popularity: 'desc' }, { monthlyListeners: 'desc' }],
        take: 14,
        include: { _count: { select: { tracks: true, albums: true, followers: true } } },
      }),
    ]);

    let recentlyPlayed: unknown[] = [];
    let recentlyViewedAlbums: unknown[] = [];
    let madeForYou: unknown[] = [];
    let yourPlaylists: unknown[] = [];

    if (userId) {
      const [recentRes, viewedRows, recs, playlists] = await Promise.all([
        this.playback.getRecentlyPlayed(userId, 12),
        this.prisma.recentlyViewedAlbum.findMany({
          where: { userId },
          orderBy: { viewedAt: 'desc' },
          take: 10,
          include: {
            album: {
              include: {
                artist: { select: { id: true, name: true, slug: true, verified: true } },
                _count: { select: { tracks: true } },
              },
            },
          },
        }),
        this.recommendations.getPersonalizedRecommendations(userId, 12, false),
        this.prisma.playlist.findMany({
          where: { ownerId: userId },
          orderBy: { updatedAt: 'desc' },
          take: 8,
          include: {
            owner: { select: { id: true, profile: { select: { username: true, displayName: true } } } },
            _count: { select: { tracks: true, followers: true } },
          },
        }),
      ]);
      recentlyPlayed = recentRes.uniqueTracks;
      recentlyViewedAlbums = viewedRows.map((v) => v.album);
      madeForYou = recs;
      yourPlaylists = playlists;
    } else {
      madeForYou = fullStreamTracks.slice(0, 10);
    }

    return {
      recentlyPlayed,
      recentlyViewedAlbums,
      madeForYou,
      trendingNow: trendingTracks,
      fullStreamHighlights: fullStreamTracks,
      popularAlbums,
      newReleases,
      popularArtists,
      recommendedArtists,
      popularGenres,
      moodPlaylists,
      yourPlaylists,
      editorialPlaylists,
      dailyMixes,
    };
  }

  async getExploreFeed(params?: {
    genreSlug?: string;
    mood?: string;
    availability?: string;
  }) {
    const genreSlug = params?.genreSlug;
    const availability = params?.availability;

    const genres = await this.prisma.genre.findMany({
      orderBy: { tracks: { _count: 'desc' } },
      include: { _count: { select: { tracks: true } } },
    });

    const availabilityFilter =
      availability === 'FULL_TRACK' || availability === 'FULL_STREAM'
        ? {
            playbackAvailability: { in: [PlaybackAvailability.FULL_TRACK, PlaybackAvailability.FULL_STREAM] },
            duration: { gte: 90 },
          }
        : availability === 'PREVIEW_ONLY'
          ? { playbackAvailability: PlaybackAvailability.PREVIEW_ONLY }
          : availability === 'VIDEO'
            ? { videoId: { not: null } }
            : {};

    const trackWhere = {
      status: ContentStatus.PUBLISHED,
      ...availabilityFilter,
      ...(genreSlug
        ? { genres: { some: { genre: { slug: genreSlug } } } }
        : {}),
    };

    const [
      popularArtists,
      trendingTracks,
      latestTracks,
      trendingAlbums,
      newReleases,
      moodPlaylists,
      editorialPlaylists,
      featuredPlaylists,
    ] = await Promise.all([
      this.prisma.artist.findMany({
        where: genreSlug
          ? {
              tracks: { some: { genres: { some: { genre: { slug: genreSlug } } } } },
            }
          : undefined,
        orderBy: [{ popularity: 'desc' }, { monthlyListeners: 'desc' }],
        take: 14,
        include: { _count: { select: { tracks: true, albums: true, followers: true } } },
      }),
      this.prisma.track.findMany({
        where: trackWhere,
        orderBy: [{ popularity: 'desc' }, { playCount: 'desc' }],
        take: 25,
        include: TRACK_INCLUDE,
      }),
      this.prisma.track.findMany({
        where: trackWhere,
        orderBy: [{ releaseDate: 'desc' }, { createdAt: 'desc' }],
        take: 20,
        include: TRACK_INCLUDE,
      }),
      this.prisma.album.findMany({
        where: {
          status: ContentStatus.PUBLISHED,
          ...(genreSlug
            ? { tracks: { some: { genres: { some: { genre: { slug: genreSlug } } } } } }
            : {}),
        },
        orderBy: [{ popularity: 'desc' }, { tracks: { _count: 'desc' } }],
        take: 12,
        include: {
          artist: { select: { id: true, name: true, slug: true, verified: true } },
          _count: { select: { tracks: true } },
        },
      }),
      this.prisma.album.findMany({
        where: {
          status: ContentStatus.PUBLISHED,
          releaseDate: { not: null },
          ...(genreSlug
            ? { tracks: { some: { genres: { some: { genre: { slug: genreSlug } } } } } }
            : {}),
        },
        orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }],
        take: 12,
        include: {
          artist: { select: { id: true, name: true, slug: true, verified: true } },
          _count: { select: { tracks: true } },
        },
      }),
      this.prisma.playlist.findMany({
        where: {
          isPublic: true,
          mood: params?.mood ? { equals: params.mood, mode: 'insensitive' } : { not: null },
        },
        orderBy: { title: 'asc' },
        include: {
          owner: { select: { id: true, profile: { select: { username: true, displayName: true } } } },
          _count: { select: { tracks: true, followers: true } },
        },
      }),
      this.prisma.playlist.findMany({
        where: { isPublic: true, isEditorial: true, mood: null },
        orderBy: { updatedAt: 'desc' },
        take: 10,
        include: {
          owner: { select: { id: true, profile: { select: { username: true, displayName: true } } } },
          _count: { select: { tracks: true, followers: true } },
        },
      }),
      this.prisma.playlist.findMany({
        where: { isPublic: true },
        orderBy: [{ followers: { _count: 'desc' } }, { updatedAt: 'desc' }],
        take: 12,
        include: {
          owner: { select: { id: true, profile: { select: { username: true, displayName: true } } } },
          _count: { select: { tracks: true, followers: true } },
        },
      }),
    ]);

    return {
      genres,
      popularArtists,
      topTracks: trendingTracks,
      latestTracks,
      albums: trendingAlbums,
      trendingAlbums,
      newReleases,
      moodPlaylists,
      editorialPlaylists,
      featuredPlaylists,
    };
  }

  async getLandingShowcase() {
    const cached = await this.cache.get<Record<string, unknown>>('catalog:landing:v3');
    if (cached) return cached;

    const [
      trackCount,
      fullStreamCount,
      artistCount,
      albumCount,
      genreCount,
      featuredTracks,
      featuredAlbums,
      popularArtists,
      genres,
    ] = await Promise.all([
      this.prisma.track.count({ where: { status: ContentStatus.PUBLISHED } }),
      this.prisma.track.count({
        where: {
          status: ContentStatus.PUBLISHED,
          playbackAvailability: { in: [PlaybackAvailability.FULL_TRACK, PlaybackAvailability.FULL_STREAM] },
          duration: { gte: 90 },
        },
      }),
      this.prisma.artist.count(),
      this.prisma.album.count({ where: { status: ContentStatus.PUBLISHED } }),
      this.prisma.genre.count(),
      this.prisma.track.findMany({
        where: {
          status: ContentStatus.PUBLISHED,
          playbackAvailability: {
            in: [
              PlaybackAvailability.FULL_TRACK,
              PlaybackAvailability.FULL_STREAM,
              PlaybackAvailability.PREVIEW_ONLY,
            ],
          },
        },
        orderBy: [{ popularity: 'desc' }, { playCount: 'desc' }],
        take: 8,
        include: TRACK_INCLUDE,
      }),
      this.prisma.album.findMany({
        where: { status: ContentStatus.PUBLISHED },
        orderBy: [{ popularity: 'desc' }, { tracks: { _count: 'desc' } }],
        take: 6,
        include: {
          artist: { select: { id: true, name: true, slug: true, verified: true } },
          _count: { select: { tracks: true } },
        },
      }),
      this.prisma.artist.findMany({
        orderBy: [{ popularity: 'desc' }, { monthlyListeners: 'desc' }],
        take: 8,
        include: { _count: { select: { tracks: true, albums: true, followers: true } } },
      }),
      this.prisma.genre.findMany({
        take: 12,
        orderBy: { tracks: { _count: 'desc' } },
        include: { _count: { select: { tracks: true } } },
      }),
    ]);

    const payload = {
      stats: { trackCount, fullStreamCount, artistCount, albumCount, genreCount },
      featuredTracks,
      featuredAlbums,
      popularArtists,
      genres,
    };

    await this.cache.set('catalog:landing:v3', payload, 120);
    return payload;
  }

  async listTracks(params: {
    page?: number;
    limit?: number;
    genre?: string;
    sort?: string;
    availability?: string;
  }) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 24));
    const where = {
      status: ContentStatus.PUBLISHED,
      ...(params.genre ? { genres: { some: { genre: { slug: params.genre } } } } : {}),
      ...(params.availability === 'FULL_STREAM'
        ? { playbackAvailability: PlaybackAvailability.FULL_STREAM }
        : params.availability === 'PREVIEW_ONLY'
          ? { playbackAvailability: PlaybackAvailability.PREVIEW_ONLY }
          : {}),
    };

    const orderBy =
      params.sort === 'newest'
        ? [{ releaseDate: 'desc' as const }]
        : params.sort === 'title'
          ? [{ title: 'asc' as const }]
          : [{ popularity: 'desc' as const }, { playCount: 'desc' as const }];

    const [items, total] = await Promise.all([
      this.prisma.track.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: TRACK_INCLUDE,
      }),
      this.prisma.track.count({ where }),
    ]);

    return { items, total, page, limit };
  }

  async getTrackById(idOrSlug: string) {
    const track = await this.prisma.track.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
      include: {
        ...TRACK_INCLUDE,
        _count: { select: { likes: true } },
      },
    });
    if (!track) throw new NotFoundException('Track not found');
    return track;
  }

  async listArtists(page = 1, limit = 24) {
    const [items, total] = await Promise.all([
      this.prisma.artist.findMany({
        orderBy: [{ popularity: 'desc' }, { monthlyListeners: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: { _count: { select: { tracks: true, albums: true, followers: true } } },
      }),
      this.prisma.artist.count(),
    ]);
    return { items, total, page, limit };
  }

  async getArtistDetail(idOrSlug: string, viewerId?: string) {
    const artist = await this.prisma.artist.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
      include: {
        albums: {
          where: { status: ContentStatus.PUBLISHED },
          orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }],
          include: { _count: { select: { tracks: true } } },
        },
        tracks: {
          where: { status: ContentStatus.PUBLISHED },
          orderBy: [{ popularity: 'desc' }, { playCount: 'desc' }],
          take: 30,
          include: TRACK_INCLUDE,
        },
        _count: { select: { followers: true, tracks: true, albums: true } },
      },
    });

    if (!artist) throw new NotFoundException('Artist not found');

    let isFollowing = false;
    if (viewerId) {
      const f = await this.prisma.artistFollower.findUnique({
        where: { userId_artistId: { userId: viewerId, artistId: artist.id } },
      });
      isFollowing = Boolean(f);
    }

    const genreIds = Array.from(
      new Set(artist.tracks.flatMap((t) => t.genres.map((g) => g.genreId))),
    );

    const [similarArtists, relatedPlaylists] = await Promise.all([
      genreIds.length
        ? this.prisma.artist.findMany({
            where: {
              id: { not: artist.id },
              tracks: { some: { genres: { some: { genreId: { in: genreIds } } } } },
            },
            orderBy: [{ popularity: 'desc' }, { monthlyListeners: 'desc' }],
            take: 8,
            include: { _count: { select: { followers: true, tracks: true, albums: true } } },
          })
        : Promise.resolve([]),
      this.prisma.playlist.findMany({
        where: {
          isPublic: true,
          tracks: { some: { track: { artistId: artist.id } } },
        },
        take: 6,
        include: {
          owner: { select: { id: true, profile: { select: { username: true, displayName: true } } } },
          _count: { select: { tracks: true, followers: true } },
        },
      }),
    ]);

    const fullAlbums = artist.albums.filter((a) => a.albumType !== AlbumType.SINGLE);
    const singles = artist.albums.filter((a) => a.albumType === AlbumType.SINGLE);

    return {
      ...artist,
      albums: fullAlbums,
      singles,
      allReleases: artist.albums,
      isFollowing,
      similarArtists,
      relatedPlaylists,
    };
  }

  async toggleFollowArtist(userId: string, artistId: string) {
    const artist = await this.prisma.artist.findUnique({ where: { id: artistId } });
    if (!artist) throw new NotFoundException('Artist not found');

    const existing = await this.prisma.artistFollower.findUnique({
      where: { userId_artistId: { userId, artistId } },
    });

    if (existing) {
      await this.prisma.artistFollower.delete({ where: { id: existing.id } });
      return { following: false, artistId };
    }

    await this.prisma.artistFollower.create({ data: { userId, artistId } });
    return { following: true, artistId };
  }

  async getAlbumDetail(idOrSlug: string, viewerId?: string) {
    const album = await this.prisma.album.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
      include: {
        artist: {
          include: { _count: { select: { followers: true } } },
        },
        tracks: {
          where: { status: ContentStatus.PUBLISHED },
          orderBy: [{ discNumber: 'asc' }, { trackNumber: 'asc' }],
          include: TRACK_INCLUDE,
        },
      },
    });
    if (!album) throw new NotFoundException('Album not found');

    // Sync recently viewed album for authenticated user
    if (viewerId) {
      await this.prisma.recentlyViewedAlbum
        .upsert({
          where: { userId_albumId: { userId: viewerId, albumId: album.id } },
          update: { viewedAt: new Date() },
          create: { userId: viewerId, albumId: album.id },
        })
        .catch(() => {});
    }

    const moreByArtist = await this.prisma.album.findMany({
      where: {
        artistId: album.artistId,
        id: { not: album.id },
        status: ContentStatus.PUBLISHED,
      },
      orderBy: [{ releaseDate: 'desc' }, { popularity: 'desc' }],
      take: 8,
      include: {
        artist: { select: { id: true, name: true, slug: true } },
        _count: { select: { tracks: true } },
      },
    });

    return { ...album, moreByArtist };
  }

  async listGenres() {
    return this.prisma.genre.findMany({
      orderBy: { tracks: { _count: 'desc' } },
      include: { _count: { select: { tracks: true } } },
    });
  }

  /**
   * Dedicated "Full Songs" catalog endpoint.
   * Strictly returns ONLY verified full-length recordings (>= 90s, FULL_TRACK).
   * Never includes 30-second previews or metadata-only entries.
   */
  async getFullSongs(params: {
    genre?: string;
    sort?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 30));

    const baseWhere = {
      status: ContentStatus.PUBLISHED,
      playbackAvailability: {
        in: [PlaybackAvailability.FULL_TRACK, PlaybackAvailability.FULL_STREAM],
      },
      duration: { gte: 90 },
      audioUrl: { not: null },
      ...(params.genre
        ? { genres: { some: { genre: { slug: params.genre } } } }
        : {}),
    };

    const orderBy =
      params.sort === 'newest'
        ? [{ releaseDate: 'desc' as const }]
        : params.sort === 'title'
          ? [{ title: 'asc' as const }]
          : [{ popularity: 'desc' as const }, { playCount: 'desc' as const }];

    const [
      items,
      total,
      fullTrackCount,
      previewOnlyCount,
      videoCount,
      lyricsCount,
      genres,
    ] = await Promise.all([
      this.prisma.track.findMany({
        where: baseWhere,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: TRACK_INCLUDE,
      }),
      this.prisma.track.count({ where: baseWhere }),
      this.prisma.track.count({
        where: {
          status: ContentStatus.PUBLISHED,
          playbackAvailability: {
            in: [PlaybackAvailability.FULL_TRACK, PlaybackAvailability.FULL_STREAM],
          },
          duration: { gte: 90 },
        },
      }),
      this.prisma.track.count({
        where: {
          status: ContentStatus.PUBLISHED,
          playbackAvailability: PlaybackAvailability.PREVIEW_ONLY,
        },
      }),
      this.prisma.track.count({
        where: { status: ContentStatus.PUBLISHED, videoId: { not: null } },
      }),
      this.prisma.track.count({
        where: { status: ContentStatus.PUBLISHED, hasLyrics: true },
      }),
      this.prisma.genre.findMany({
        orderBy: { tracks: { _count: 'desc' } },
        include: { _count: { select: { tracks: true } } },
      }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      breakdown: {
        fullTrackCount,
        previewOnlyCount,
        videoCount,
        lyricsCount,
      },
      genres,
    };
  }

  /**
   * Trending Worldwide & Trending by Country charts.
   */
  async getTrendingByCountry(countryCode?: string, limit = 25) {
    const code = countryCode && countryCode !== 'ALL' ? countryCode.toUpperCase() : undefined;

    const [tracks, countryGroups] = await Promise.all([
      this.prisma.track.findMany({
        where: {
          status: ContentStatus.PUBLISHED,
          ...(code ? { countryCode: code } : {}),
        },
        orderBy: [{ popularity: 'desc' }, { playCount: 'desc' }],
        take: Math.min(50, limit),
        include: TRACK_INCLUDE,
      }),
      this.prisma.track.groupBy({
        by: ['countryCode'],
        where: { status: ContentStatus.PUBLISHED, countryCode: { not: null } },
        _count: { id: true },
        orderBy: { _count: { id: 'desc' } },
      }),
    ]);

    const COUNTRY_NAMES: Record<string, string> = {
      US: 'United States',
      CA: 'Canada',
      GB: 'United Kingdom',
      KR: 'South Korea (K-Pop)',
      RU: 'Russia',
      KZ: 'Kazakhstan',
      KG: 'Kyrgyzstan',
      UZ: 'Uzbekistan',
      TR: 'Turkey',
      EG: 'Egypt (Arabic)',
      LB: 'Lebanon (Arabic)',
      PR: 'Puerto Rico (Latin)',
      ES: 'Spain',
      CO: 'Colombia',
      MX: 'Mexico',
      AU: 'Australia',
      JP: 'Japan',
      BB: 'Barbados',
    };

    return {
      country: code || 'ALL',
      tracks,
      countries: countryGroups
        .filter((g) => Boolean(g.countryCode))
        .map((g) => ({
          code: g.countryCode!,
          name: COUNTRY_NAMES[g.countryCode!] || g.countryCode!,
          trackCount: g._count.id,
        })),
    };
  }
}
