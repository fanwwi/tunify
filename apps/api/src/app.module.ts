import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { CacheModule } from './cache/cache.module';
import { StorageModule } from './storage/storage.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { YouTubeModule } from './modules/youtube/youtube.module';
import { DiscoveryModule } from './modules/discovery/discovery.module';
import { TasteModule } from './modules/taste/taste.module';
import { SmartShuffleModule } from './modules/smart-shuffle/smart-shuffle.module';
import { LibraryModule } from './modules/library/library.module';
import { PlaybackModule } from './modules/playback/playback.module';
import { SearchModule } from './modules/search/search.module';
import { PlaylistsModule } from './modules/playlists/playlists.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { LyricsModule } from './modules/lyrics/lyrics.module';
import { AdminModule } from './modules/admin/admin.module';
import { HealthController } from './health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 180,
      },
    ]),
    PrismaModule,
    CacheModule,
    StorageModule,
    AuditModule,
    YouTubeModule,
    AuthModule,
    UsersModule,
    DiscoveryModule,
    TasteModule,
    SmartShuffleModule,
    LibraryModule,
    PlaybackModule,
    SearchModule,
    PlaylistsModule,
    AnalyticsModule,
    LyricsModule,
    AdminModule,
  ],
  controllers: [HealthController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
