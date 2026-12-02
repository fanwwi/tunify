import { Controller, Delete, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { VideoContentType } from '@prisma/client';
import { SearchService } from './search.service';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Global Music Search')
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @Throttle({ default: { limit: 40, ttl: 60000 } })
  @UseGuards(OptionalJwtAuthGuard)
  search(
    @CurrentUser() user: AuthUser | undefined,
    @Query('q') q = '',
    @Query('type') type?: 'all' | 'songs' | 'artists' | 'albums' | 'videos' | 'genres',
    @Query('region') region?: string,
    @Query('language') language?: string,
    @Query('contentType') contentType?: VideoContentType,
    @Query('order') order?: 'relevance' | 'date' | 'viewCount',
    @Query('pageToken') pageToken?: string,
    @Query('limit') limit = '18',
  ) {
    return this.searchService.search({
      q,
      userId: user?.id,
      type,
      regionCode: region,
      language,
      contentType,
      order,
      pageToken,
      limit: parseInt(limit, 10) || 18,
    });
  }

  @Get('suggestions')
  @UseGuards(OptionalJwtAuthGuard)
  suggestions(@CurrentUser() user: AuthUser | undefined, @Query('q') q = '') {
    return this.searchService.getSuggestions(q, user?.id);
  }

  @Get('recent')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  recent(@CurrentUser() user: AuthUser) {
    return this.searchService.getRecentSearches(user.id);
  }

  @Delete('recent')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  clearRecent(@CurrentUser() user: AuthUser) {
    return this.searchService.clearRecentSearches(user.id);
  }

  @Get('popular')
  popular() {
    return this.searchService.getPopularSearches();
  }
}
