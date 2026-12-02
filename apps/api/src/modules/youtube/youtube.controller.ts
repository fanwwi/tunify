import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { YouTubeService } from './youtube.service';

@ApiTags('YouTube Music API')
@Controller('youtube')
export class YouTubeController {
  constructor(private readonly youtube: YouTubeService) {}

  @Get('status')
  getStatus() {
    return this.youtube.getQuotaStatus();
  }

  @Get('videos/:videoId')
  async getVideo(@Param('videoId') videoId: string) {
    const [item] = await this.youtube.getVideosByIds([videoId]);
    const quota = await this.youtube.getQuotaStatus();
    return {
      video: item || null,
      apiConfigured: quota.configured,
      quotaExceeded: quota.softLimitReached,
    };
  }

  @Get('channels/:channelId')
  async getChannel(@Param('channelId') channelId: string, @Query('name') name?: string) {
    const channel = await this.youtube.getChannelSummary(channelId);
    const searchQuery = channel?.name || name || channelId;
    const videos = searchQuery
      ? await this.youtube.searchMusic({
          query: `${searchQuery} official music`,
          maxResults: 15,
          cacheTtlSec: 30 * 60,
        })
      : null;

    return {
      channel:
        channel ||
        (name
          ? {
              channelId,
              name,
              youtubeChannelUrl: `https://www.youtube.com/channel/${channelId}`,
            }
          : null),
      videos: videos?.items || [],
      apiConfigured: this.youtube.isConfigured(),
      warning: videos?.warning,
    };
  }
}
