import { Controller, Get, Delete, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SearchService } from './search.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Search & Discovery')
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  search(
    @Query('q') q = '',
    @Query('type') type: 'all' | 'tracks' | 'artists' | 'albums' | 'playlists' | 'genres' = 'all',
    @Query('genre') genre?: string,
    @Query('sort') sort: 'relevance' | 'plays' | 'newest' | 'duration' = 'relevance',
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @CurrentUser() user?: AuthUser,
  ) {
    return this.searchService.search({
      q,
      type,
      genre,
      sort,
      page: parseInt(page, 10) || 1,
      limit: parseInt(limit, 10) || 20,
      userId: user?.id,
    });
  }

  @Get('suggestions')
  suggestions(@Query('q') q = '') {
    return this.searchService.getSuggestions(q);
  }

  @Get('trending')
  trending() {
    return this.searchService.getTrendingSearches();
  }

  @Get('history')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  history(@CurrentUser() user: AuthUser) {
    return this.searchService.getUserHistory(user.id);
  }

  @Delete('history')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  clearHistory(@CurrentUser() user: AuthUser) {
    return this.searchService.clearUserHistory(user.id);
  }
}
