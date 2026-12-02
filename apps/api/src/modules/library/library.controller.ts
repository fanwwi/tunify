import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { VideoContentType } from '@prisma/client';
import { IsArray, IsBoolean, IsEnum, IsNumber, IsOptional, IsString } from 'class-validator';
import { LibraryService } from './library.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

class ToggleFavoriteSongDto {
  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsString() artist?: string;
  @IsOptional() @IsString() channelId?: string;
  @IsOptional() @IsString() channelTitle?: string;
  @IsOptional() @IsString() thumbnailUrl?: string;
  @IsOptional() @IsNumber() durationSec?: number;
  @IsOptional() @IsString() genre?: string;
  @IsOptional() @IsString() countryCode?: string;
  @IsOptional() @IsString() language?: string;
  @IsOptional() @IsEnum(VideoContentType) contentType?: VideoContentType;
  @IsOptional() @IsBoolean() verifiedOfficial?: boolean;
}

class ToggleFavoriteArtistDto {
  @IsString() channelId: string;
  @IsString() artistName: string;
  @IsOptional() @IsString() thumbnailUrl?: string;
  @IsOptional() @IsString() countryCode?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) genres?: string[];
}

class ToggleFavoriteAlbumDto {
  @IsString() albumKey: string;
  @IsString() title: string;
  @IsString() artistName: string;
  @IsOptional() @IsString() channelId?: string;
  @IsOptional() @IsString() thumbnailUrl?: string;
  @IsOptional() @IsString() releaseYear?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) videoIds?: string[];
}

@ApiTags('Personal Library & Favorites')
@Controller('library')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class LibraryController {
  constructor(private readonly libraryService: LibraryService) {}

  @Get()
  getOverview(@CurrentUser() user: AuthUser) {
    return this.libraryService.getOverview(user.id);
  }

  @Get('liked')
  getLiked(
    @CurrentUser() user: AuthUser,
    @Query('page') page = '1',
    @Query('limit') limit = '50',
  ) {
    return this.libraryService.getFavoriteSongs(
      user.id,
      Math.max(1, parseInt(page, 10) || 1),
      Math.min(100, Math.max(1, parseInt(limit, 10) || 50)),
    );
  }

  @Get('liked/ids')
  async getLikedIds(@CurrentUser() user: AuthUser) {
    const ids = await this.libraryService.getLikedIds(user.id);
    return { ids };
  }

  @Post('liked/:videoId')
  toggleLike(
    @CurrentUser() user: AuthUser,
    @Param('videoId') videoId: string,
    @Body() dto?: ToggleFavoriteSongDto,
  ) {
    return this.libraryService.toggleFavoriteSong(user.id, videoId, {
      videoId,
      ...dto,
    });
  }

  @Post('artists')
  toggleArtist(@CurrentUser() user: AuthUser, @Body() dto: ToggleFavoriteArtistDto) {
    return this.libraryService.toggleFavoriteArtist(user.id, dto);
  }

  @Post('albums')
  toggleAlbum(@CurrentUser() user: AuthUser, @Body() dto: ToggleFavoriteAlbumDto) {
    return this.libraryService.toggleFavoriteAlbum(user.id, dto);
  }
}
