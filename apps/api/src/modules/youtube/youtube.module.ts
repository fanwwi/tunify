import { Global, Module } from '@nestjs/common';
import { YouTubeService } from './youtube.service';
import { YouTubeQuotaService } from './youtube-quota.service';
import { YouTubeController } from './youtube.controller';

@Global()
@Module({
  controllers: [YouTubeController],
  providers: [YouTubeQuotaService, YouTubeService],
  exports: [YouTubeQuotaService, YouTubeService],
})
export class YouTubeModule {}
