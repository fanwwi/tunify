import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PrismaService } from './prisma/prisma.service';
import { CacheService } from './cache/cache.service';
import { YouTubeService } from './modules/youtube/youtube.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly youtube: YouTubeService,
  ) {}

  @Get()
  async check() {
    const [usersCount, playlistsCount, favoritesCount, youtubeQuota] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.playlist.count(),
      this.prisma.favoriteSong.count(),
      this.youtube.getQuotaStatus(),
    ]);
    return {
      status: 'ok',
      service: 'TUNIFY 5.0 API',
      timestamp: new Date().toISOString(),
      database: 'connected',
      redis: this.cache.isRedisConnected() ? 'connected' : 'in-memory-fallback',
      youtube: youtubeQuota,
      stats: {
        users: usersCount,
        playlists: playlistsCount,
        favoriteSongs: favoritesCount,
      },
    };
  }
}
