import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PrismaService } from './prisma/prisma.service';
import { CacheService } from './cache/cache.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  @Get()
  async check() {
    const [trackCount, artistCount] = await Promise.all([
      this.prisma.track.count(),
      this.prisma.artist.count(),
    ]);
    return {
      status: 'ok',
      service: 'SONORA API',
      timestamp: new Date().toISOString(),
      database: 'connected',
      redis: this.cache.isRedisConnected() ? 'connected' : 'in-memory-fallback',
      catalog: { tracks: trackCount, artists: artistCount },
    };
  }
}
