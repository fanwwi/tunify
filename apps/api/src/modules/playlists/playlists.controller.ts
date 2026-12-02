import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { IsArray, IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PlaylistsService } from './playlists.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

class CreatePlaylistDto {
  @IsString() @MinLength(1) @MaxLength(100) title: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsBoolean() isPublic?: boolean;
  @IsOptional() @IsBoolean() isCollaborative?: boolean;
}

class UpdatePlaylistDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100) title?: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsBoolean() isPublic?: boolean;
  @IsOptional() @IsBoolean() isCollaborative?: boolean;
  @IsOptional() @IsString() coverUrl?: string;
}

class AddTrackDto {
  @IsString() trackId: string;
}

class ReorderTracksDto {
  @IsArray() @IsString({ each: true }) trackIds: string[];
}

@ApiTags('Playlists')
@Controller('playlists')
export class PlaylistsController {
  constructor(private readonly playlistsService: PlaylistsService) {}

  @Get()
  listPublic(@Query('page') page = '1', @Query('limit') limit = '20') {
    return this.playlistsService.listPublic(
      parseInt(page, 10) || 1,
      parseInt(limit, 10) || 20,
    );
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  getDetail(@Param('id') id: string, @CurrentUser() user?: AuthUser) {
    return this.playlistsService.getDetail(id, user);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreatePlaylistDto) {
    return this.playlistsService.create(user.id, dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  update(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdatePlaylistDto,
  ) {
    return this.playlistsService.update(id, user, dto);
  }

  @Post(':id/cover')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 8 * 1024 * 1024 } }))
  uploadCover(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.playlistsService.uploadCover(id, user, file);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  delete(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.playlistsService.delete(id, user);
  }

  @Post(':id/tracks')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  addTrack(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: AddTrackDto,
  ) {
    return this.playlistsService.addTrack(id, dto.trackId, user);
  }

  @Delete(':id/tracks/:trackId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  removeTrack(
    @Param('id') id: string,
    @Param('trackId') trackId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.playlistsService.removeTrack(id, trackId, user);
  }

  @Put(':id/reorder')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  reorderTracks(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ReorderTracksDto,
  ) {
    return this.playlistsService.reorderTracks(id, dto.trackIds, user);
  }

  @Post(':id/follow')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  toggleFollow(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.playlistsService.toggleFollow(id, user.id);
  }
}
