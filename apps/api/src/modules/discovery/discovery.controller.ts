import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DiscoveryService } from './discovery.service';

@ApiTags('Music Discovery & Popular Charts')
@Controller('discovery')
export class DiscoveryController {
  constructor(private readonly discovery: DiscoveryService) {}

  @Get('categories')
  getCategories() {
    return this.discovery.getCategoryDirectory();
  }

  @Get('categories/:slug')
  getCategoryItems(
    @Param('slug') slug: string,
    @Query('pageToken') pageToken?: string,
    @Query('limit') limit = '16',
  ) {
    return this.discovery.getCategoryItems(slug, pageToken, parseInt(limit, 10) || 16);
  }

  @Get('popular')
  getPopular(
    @Query('chart') chart?: string,
    @Query('genre') genre?: string,
    @Query('pageToken') pageToken?: string,
    @Query('limit') limit = '20',
  ) {
    return this.discovery.getPopular({
      chart,
      genre,
      pageToken,
      limit: parseInt(limit, 10) || 20,
    });
  }

  @Get('home')
  getHomeFeed() {
    return this.discovery.getHomeFeed();
  }
}
