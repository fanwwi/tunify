import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { RecommendationsModule } from '../recommendations/recommendations.module';
import { PlaybackModule } from '../playback/playback.module';

@Module({
  imports: [RecommendationsModule, PlaybackModule],
  controllers: [CatalogController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
