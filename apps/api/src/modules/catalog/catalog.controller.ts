import { Controller, Get, Post, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CatalogService } from './catalog.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Music Catalog')
@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get('landing')
  getLanding() {
    return this.catalogService.getLandingShowcase();
  }

  @Get('home')
  @UseGuards(OptionalJwtAuthGuard)
  getHome(@CurrentUser() user?: AuthUser) {
    return this.catalogService.getHomeFeed(user?.id);
  }

  @Get('explore')
  getExplore(
    @Query('genre') genre?: string,
    @Query('mood') mood?: string,
    @Query('availability') availability?: string,
  ) {
    return this.catalogService.getExploreFeed({ genreSlug: genre, mood, availability });
  }

  @Get('full-songs')
  getFullSongs(
    @Query('genre') genre?: string,
    @Query('sort') sort?: string,
    @Query('page') page = '1',
    @Query('limit') limit = '30',
  ) {
    return this.catalogService.getFullSongs({
      genre,
      sort,
      page: parseInt(page, 10) || 1,
      limit: parseInt(limit, 10) || 30,
    });
  }

  @Get('trending')
  getTrending(@Query('country') country?: string, @Query('limit') limit = '25') {
    return this.catalogService.getTrendingByCountry(country, parseInt(limit, 10) || 25);
  }

  @Get('tracks')
  listTracks(
    @Query('page') page = '1',
    @Query('limit') limit = '24',
    @Query('genre') genre?: string,
    @Query('sort') sort?: string,
    @Query('availability') availability?: string,
  ) {
    return this.catalogService.listTracks({
      page: parseInt(page, 10) || 1,
      limit: parseInt(limit, 10) || 24,
      genre,
      sort,
      availability,
    });
  }

  @Get('tracks/:id')
  getTrack(@Param('id') id: string) {
    return this.catalogService.getTrackById(id);
  }

  @Get('artists')
  listArtists(@Query('page') page = '1', @Query('limit') limit = '24') {
    return this.catalogService.listArtists(
      parseInt(page, 10) || 1,
      parseInt(limit, 10) || 24,
    );
  }

  @Get('artists/:id')
  @UseGuards(OptionalJwtAuthGuard)
  getArtist(@Param('id') id: string, @CurrentUser() user?: AuthUser) {
    return this.catalogService.getArtistDetail(id, user?.id);
  }

  @Post('artists/:id/follow')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  toggleFollowArtist(@CurrentUser() user: AuthUser, @Param('id') artistId: string) {
    return this.catalogService.toggleFollowArtist(user.id, artistId);
  }

  @Get('albums/:id')
  @UseGuards(OptionalJwtAuthGuard)
  getAlbum(@Param('id') id: string, @CurrentUser() user?: AuthUser) {
    return this.catalogService.getAlbumDetail(id, user?.id);
  }

  @Get('genres')
  listGenres() {
    return this.catalogService.listGenres();
  }
}
