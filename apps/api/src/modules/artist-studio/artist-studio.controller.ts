import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { AlbumType } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ArtistStudioService } from './artist-studio.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

class UpsertArtistProfileDto {
  @IsString() @MinLength(2) @MaxLength(80) name: string;
  @IsOptional() @IsString() @MaxLength(1000) bio?: string;
  @IsOptional() @IsString() @MaxLength(60) country?: string;
  @IsOptional() @IsString() imageUrl?: string;
}

class CreateAlbumDto {
  @IsString() @MinLength(1) @MaxLength(120) title: string;
  @IsOptional() @IsEnum(AlbumType) albumType?: AlbumType;
  @IsOptional() @IsString() releaseDate?: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @IsString() coverUrl?: string;
}

@ApiTags('Artist Studio')
@Controller('artist-studio')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ArtistStudioController {
  constructor(private readonly artistStudioService: ArtistStudioService) {}

  @Get('dashboard')
  getDashboard(@CurrentUser() user: AuthUser) {
    return this.artistStudioService.getMyArtistDashboard(user.id);
  }

  @Post('profile')
  upsertProfile(@CurrentUser() user: AuthUser, @Body() dto: UpsertArtistProfileDto) {
    return this.artistStudioService.createOrUpdateArtistProfile(user.id, dto);
  }

  @Post('albums')
  createAlbum(@CurrentUser() user: AuthUser, @Body() dto: CreateAlbumDto) {
    return this.artistStudioService.createAlbum(user.id, dto);
  }

  @Post('tracks')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('audio', { limits: { fileSize: 50 * 1024 * 1024 } }))
  uploadTrack(
    @CurrentUser() user: AuthUser,
    @UploadedFile() audio: Express.Multer.File,
    @Body()
    body: {
      title: string;
      duration?: string;
      albumId?: string;
      genreIds?: string;
      coverUrl?: string;
      licenseType?: string;
      explicit?: string;
      trackNumber?: string;
    },
  ) {
    const genreIds = body.genreIds
      ? body.genreIds.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
    return this.artistStudioService.uploadTrack(user.id, audio, {
      title: body.title,
      duration: parseInt(body.duration || '180', 10) || 180,
      albumId: body.albumId || undefined,
      genreIds,
      coverUrl: body.coverUrl || undefined,
      licenseType: body.licenseType || undefined,
      explicit: body.explicit === 'true',
      trackNumber: parseInt(body.trackNumber || '1', 10) || 1,
    });
  }

  @Delete('tracks/:trackId')
  deleteTrack(@CurrentUser() user: AuthUser, @Param('trackId') trackId: string) {
    return this.artistStudioService.deleteMyTrack(user.id, trackId);
  }
}
