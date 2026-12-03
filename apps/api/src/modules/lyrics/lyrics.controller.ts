import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  Header,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { LyricsFormat, Role } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional, IsString, MinLength } from 'class-validator';
import { LyricsService } from './lyrics.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

class SubmitLyricsDto {
  @IsString() language: string;
  @IsOptional() @IsString() label?: string;
  @IsOptional() @IsEnum(LyricsFormat) format?: LyricsFormat;
  @IsString() @MinLength(2) content: string;
  @IsOptional() @IsBoolean() isTranslation?: boolean;
  @IsOptional() @IsString() titleHint?: string;
  @IsOptional() @IsString() artistHint?: string;
  @IsOptional() @IsString() licenseNote?: string;
}

class ReviewLyricsDto {
  @IsString() decision: 'APPROVE' | 'REJECT';
  @IsOptional() @IsString() reviewNotes?: string;
}

@ApiTags('Authorized Lyrics')
@Controller('lyrics')
export class LyricsController {
  constructor(private readonly lyricsService: LyricsService) {}

  @Get('video/:videoId')
  @Header('Cache-Control', 'no-store, no-cache, must-revalidate')
  getVideoLyrics(
    @Param('videoId') videoId: string,
    @Query('title') title?: string,
    @Query('artist') artist?: string,
  ) {
    return this.lyricsService.getVideoLyrics(videoId, title, artist);
  }

  @Post('video/:videoId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  submitLyrics(
    @CurrentUser() user: AuthUser,
    @Param('videoId') videoId: string,
    @Body() dto: SubmitLyricsDto,
  ) {
    return this.lyricsService.submitLyrics(user, videoId, dto);
  }

  @Get('admin/queue')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @ApiBearerAuth()
  getModerationQueue() {
    return this.lyricsService.listLyricsModerationQueue();
  }

  @Post('admin/:id/review')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @ApiBearerAuth()
  reviewLyrics(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body() dto: ReviewLyricsDto,
  ) {
    return this.lyricsService.reviewLyrics(admin.id, id, dto);
  }
}
