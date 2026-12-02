import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { POPULAR_CACHE_TTL_SEC, YouTubeService } from './youtube.service';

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
      quotaExceeded: quota.quotaExhaustedToday || quota.softLimitReached,
      errorCode: !quota.configured
        ? 'API_NOT_CONFIGURED'
        : quota.quotaExhaustedToday
          ? 'QUOTA_EXCEEDED'
          : null,
    };
  }

  @Get('channels/:channelId')
  async getChannel(@Param('channelId') channelId: string, @Query('name') name?: string) {
    const channel = await this.youtube.getChannelSummary(channelId);
    const searchQuery = channel?.name || name || channelId;

    // First check already-cached candidate pool for this channel (0 search.list quota!)
    const pooled = (await this.youtube.getCandidatePool(['all'])).filter(
      (item) =>
        item.channelId === channelId ||
        (searchQuery && item.artist.toLowerCase().includes(searchQuery.toLowerCase())),
    );

    let videos = pooled;
    let warning: string | undefined;
    let errorCode: string | null = null;
    let quotaExceeded = false;

    if (videos.length < 4 && searchQuery) {
      const searchRes = await this.youtube.searchMusic({
        query: `${searchQuery} official music`,
        maxResults: 12,
        cacheTtlSec: POPULAR_CACHE_TTL_SEC, // 8h cache
      });
      if (searchRes.items.length > 0) {
        videos = searchRes.items;
      }
      warning = searchRes.warning;
      errorCode = searchRes.errorCode;
      quotaExceeded = searchRes.quotaExceeded;
    }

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
      videos,
      apiConfigured: this.youtube.isConfigured(),
      quotaExceeded,
      errorCode,
      warning,
    };
  }
}
