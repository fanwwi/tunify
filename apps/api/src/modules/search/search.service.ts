import { Injectable } from '@nestjs/common';
import { ContentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TRACK_INCLUDE } from '../library/library.service';

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(params: {
    q: string;
    type?: 'all' | 'tracks' | 'artists' | 'albums' | 'playlists' | 'genres';
    genre?: string;
    sort?: 'relevance' | 'plays' | 'newest' | 'duration';
    page?: number;
    limit?: number;
    userId?: string;
  }) {
    const query = (params.q || '').trim();
    const type = params.type || 'all';
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(50, Math.max(1, params.limit || 20));
    const skip = (page - 1) * limit;

    if (!query) {
      return {
        query: '',
        tracks: { items: [], total: 0 },
        artists: { items: [], total: 0 },
        albums: { items: [], total: 0 },
        playlists: { items: [], total: 0 },
        genres: { items: [], total: 0 },
      };
    }

    const pattern = `%${query}%`;

    // Use PostgreSQL Full-Text Search (to_tsvector + plainto_tsquery) combined with ILIKE matching for prefix/partial matches
    let tracksItems: unknown[] = [];
    let tracksTotal = 0;
    if (type === 'all' || type === 'tracks') {
      const ftsIds = await this.prisma.$queryRaw<Array<{ id: string; rank: number }>>(Prisma.sql`
        SELECT t.id,
               ts_rank(
                 to_tsvector('simple', coalesce(t.title, '') || ' ' || coalesce(a.name, '') || ' ' || coalesce(al.title, '')),
                 plainto_tsquery('simple', ${query})
               ) AS rank
        FROM tracks t
        JOIN artists a ON a.id = t.artist_id
        LEFT JOIN albums al ON al.id = t.album_id
        WHERE t.status = 'PUBLISHED'
          AND (
            to_tsvector('simple', coalesce(t.title, '') || ' ' || coalesce(a.name, '') || ' ' || coalesce(al.title, '')) @@ plainto_tsquery('simple', ${query})
            OR t.title ILIKE ${pattern}
            OR a.name ILIKE ${pattern}
            OR al.title ILIKE ${pattern}
            OR EXISTS (
              SELECT 1 FROM track_lyrics tl
              WHERE tl.track_id = t.id AND tl.status = 'PUBLISHED' AND tl.content ILIKE ${pattern}
            )
          )
        ORDER BY rank DESC, t.popularity DESC, t.play_count DESC
        LIMIT 200
      `);

      const matchedIds = ftsIds.map((r) => r.id);
      if (matchedIds.length > 0) {
        const where: Prisma.TrackWhereInput = {
          id: { in: matchedIds },
          status: ContentStatus.PUBLISHED,
          ...(params.genre
            ? { genres: { some: { genre: { slug: params.genre } } } }
            : {}),
        };

        const orderBy: Prisma.TrackOrderByWithRelationInput =
          params.sort === 'plays'
            ? { playCount: 'desc' }
            : params.sort === 'newest'
              ? { releaseDate: 'desc' }
              : params.sort === 'duration'
                ? { duration: 'asc' }
                : { playCount: 'desc' };

        const [rows, total] = await Promise.all([
          this.prisma.track.findMany({
            where,
            include: TRACK_INCLUDE,
            orderBy,
            skip: type === 'tracks' ? skip : 0,
            take: type === 'tracks' ? limit : 12,
          }),
          this.prisma.track.count({ where }),
        ]);

        // Preserve FTS relevance order if sort === 'relevance'
        if (!params.sort || params.sort === 'relevance') {
          const rankIdx = new Map(matchedIds.map((id, i) => [id, i]));
          rows.sort((a, b) => (rankIdx.get(a.id) ?? 999) - (rankIdx.get(b.id) ?? 999));
        }

        tracksItems = rows;
        tracksTotal = total;
      }
    }

    let artistsItems: unknown[] = [];
    let artistsTotal = 0;
    if (type === 'all' || type === 'artists') {
      const where: Prisma.ArtistWhereInput = {
        OR: [
          { name: { contains: query, mode: 'insensitive' } },
          { bio: { contains: query, mode: 'insensitive' } },
        ],
      };
      const [rows, total] = await Promise.all([
        this.prisma.artist.findMany({
          where,
          orderBy: [{ popularity: 'desc' }, { monthlyListeners: 'desc' }],
          skip: type === 'artists' ? skip : 0,
          take: type === 'artists' ? limit : 10,
          include: { _count: { select: { tracks: true, albums: true, followers: true } } },
        }),
        this.prisma.artist.count({ where }),
      ]);
      artistsItems = rows;
      artistsTotal = total;
    }

    let albumsItems: unknown[] = [];
    let albumsTotal = 0;
    if (type === 'all' || type === 'albums') {
      const where: Prisma.AlbumWhereInput = {
        status: ContentStatus.PUBLISHED,
        OR: [
          { title: { contains: query, mode: 'insensitive' } },
          { artist: { name: { contains: query, mode: 'insensitive' } } },
        ],
      };
      const [rows, total] = await Promise.all([
        this.prisma.album.findMany({
          where,
          orderBy: [{ popularity: 'desc' }, { releaseDate: 'desc' }],
          skip: type === 'albums' ? skip : 0,
          take: type === 'albums' ? limit : 10,
          include: {
            artist: { select: { id: true, name: true, slug: true, verified: true } },
            _count: { select: { tracks: true } },
          },
        }),
        this.prisma.album.count({ where }),
      ]);
      albumsItems = rows;
      albumsTotal = total;
    }

    let playlistsItems: unknown[] = [];
    let playlistsTotal = 0;
    if (type === 'all' || type === 'playlists') {
      const where: Prisma.PlaylistWhereInput = {
        isPublic: true,
        OR: [
          { title: { contains: query, mode: 'insensitive' } },
          { description: { contains: query, mode: 'insensitive' } },
        ],
      };
      const [rows, total] = await Promise.all([
        this.prisma.playlist.findMany({
          where,
          orderBy: { followers: { _count: 'desc' } },
          skip: type === 'playlists' ? skip : 0,
          take: type === 'playlists' ? limit : 8,
          include: {
            owner: { select: { id: true, profile: { select: { username: true, displayName: true } } } },
            _count: { select: { tracks: true, followers: true } },
          },
        }),
        this.prisma.playlist.count({ where }),
      ]);
      playlistsItems = rows;
      playlistsTotal = total;
    }

    let genresItems: unknown[] = [];
    let genresTotal = 0;
    if (type === 'all' || type === 'genres') {
      const where: Prisma.GenreWhereInput = {
        OR: [
          { name: { contains: query, mode: 'insensitive' } },
          { description: { contains: query, mode: 'insensitive' } },
        ],
      };
      const [rows, total] = await Promise.all([
        this.prisma.genre.findMany({
          where,
          include: { _count: { select: { tracks: true } } },
          take: 8,
        }),
        this.prisma.genre.count({ where }),
      ]);
      genresItems = rows;
      genresTotal = total;
    }

    const totalResults =
      tracksTotal + artistsTotal + albumsTotal + playlistsTotal + genresTotal;

    // Record search query for history & trending searches
    if (query.length >= 2) {
      await this.prisma.searchHistory
        .create({
          data: {
            userId: params.userId ?? null,
            query: query.slice(0, 120),
            results: totalResults,
          },
        })
        .catch(() => {});
    }

    return {
      query,
      page,
      limit,
      totalResults,
      tracks: { items: tracksItems, total: tracksTotal },
      artists: { items: artistsItems, total: artistsTotal },
      albums: { items: albumsItems, total: albumsTotal },
      playlists: { items: playlistsItems, total: playlistsTotal },
      genres: { items: genresItems, total: genresTotal },
    };
  }

  async getSuggestions(q: string) {
    const query = (q || '').trim();
    if (query.length < 1) return { suggestions: [] };

    const [tracks, artists, albums, genres] = await Promise.all([
      this.prisma.track.findMany({
        where: { status: ContentStatus.PUBLISHED, title: { contains: query, mode: 'insensitive' } },
        select: { id: true, title: true, artist: { select: { name: true } } },
        orderBy: { playCount: 'desc' },
        take: 4,
      }),
      this.prisma.artist.findMany({
        where: { name: { contains: query, mode: 'insensitive' } },
        select: { id: true, name: true, slug: true },
        orderBy: { monthlyListeners: 'desc' },
        take: 3,
      }),
      this.prisma.album.findMany({
        where: { status: ContentStatus.PUBLISHED, title: { contains: query, mode: 'insensitive' } },
        select: { id: true, title: true, slug: true },
        take: 2,
      }),
      this.prisma.genre.findMany({
        where: { name: { contains: query, mode: 'insensitive' } },
        select: { id: true, name: true, slug: true },
        take: 2,
      }),
    ]);

    return {
      suggestions: [
        ...artists.map((a) => ({ type: 'artist', id: a.id, label: a.name, subtitle: 'Artist' })),
        ...tracks.map((t) => ({ type: 'track', id: t.id, label: t.title, subtitle: t.artist.name })),
        ...albums.map((al) => ({ type: 'album', id: al.id, label: al.title, subtitle: 'Album' })),
        ...genres.map((g) => ({ type: 'genre', id: g.slug, label: g.name, subtitle: 'Genre' })),
      ],
    };
  }

  async getTrendingSearches() {
    const grouped = await this.prisma.searchHistory.groupBy({
      by: ['query'],
      _count: { query: true },
      orderBy: { _count: { query: 'desc' } },
      take: 8,
    });

    if (grouped.length >= 4) {
      return grouped.map((g) => ({ query: g.query, count: g._count.query }));
    }

    // Supplement with real top genre names from DB if few searches yet
    const topGenres = await this.prisma.genre.findMany({
      orderBy: { tracks: { _count: 'desc' } },
      take: 8,
      select: { name: true, _count: { select: { tracks: true } } },
    });

    const combined = new Map<string, number>();
    for (const g of grouped) combined.set(g.query, g._count.query);
    for (const g of topGenres) {
      if (!combined.has(g.name)) combined.set(g.name, g._count.tracks);
    }

    return Array.from(combined.entries())
      .slice(0, 8)
      .map(([query, count]) => ({ query, count }));
  }

  async getUserHistory(userId: string) {
    const rows = await this.prisma.searchHistory.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });
    const seen = new Set<string>();
    const unique = [];
    for (const r of rows) {
      const key = r.query.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(r);
      }
      if (unique.length >= 10) break;
    }
    return unique;
  }

  async clearUserHistory(userId: string) {
    await this.prisma.searchHistory.deleteMany({ where: { userId } });
    return { cleared: true };
  }
}
