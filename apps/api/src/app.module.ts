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
import { LibraryModule } from './modules/library/library.module';
import { PlaybackModule } from './modules/playback/playback.module';
import { RecommendationsModule } from './modules/recommendations/recommendations.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { SearchModule } from './modules/search/search.module';
import { PlaylistsModule } from './modules/playlists/playlists.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { RoomsModule } from './modules/rooms/rooms.module';
import { ArtistStudioModule } from './modules/artist-studio/artist-studio.module';
import { IngestionModule } from './modules/ingestion/ingestion.module';
import { AdminModule } from './modules/admin/admin.module';
import { LyricsModule } from './modules/lyrics/lyrics.module';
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
    AuthModule,
    UsersModule,
    LibraryModule,
    PlaybackModule,
    RecommendationsModule,
    CatalogModule,
    SearchModule,
    PlaylistsModule,
    AnalyticsModule,
    RoomsModule,
    ArtistStudioModule,
    IngestionModule,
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
