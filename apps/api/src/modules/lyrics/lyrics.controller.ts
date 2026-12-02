import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { LyricsFormat, Role, SubtitleFormat } from '@prisma/client';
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
  @IsString() @MinLength(10) content: string;
  @IsOptional() @IsBoolean() isTranslation?: boolean;
}

class SubmitSubtitleDto {
  @IsString() language: string;
  @IsOptional() @IsString() label?: string;
  @IsOptional() @IsEnum(SubtitleFormat) format?: SubtitleFormat;
  @IsString() @MinLength(10) content: string;
}

class ReviewLyricsDto {
  @IsString() decision: 'APPROVE' | 'REJECT';
  @IsOptional() @IsString() reviewNotes?: string;
}

@ApiTags('Lyrics & Subtitles')
@Controller('lyrics')
export class LyricsController {
  constructor(private readonly lyricsService: LyricsService) {}

  @Get('track/:trackId')
  getTrackLyrics(@Param('trackId') trackId: string) {
    return this.lyricsService.getTrackLyricsAndSubtitles(trackId);
  }

  @Post('track/:trackId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  submitLyrics(
    @CurrentUser() user: AuthUser,
    @Param('trackId') trackId: string,
    @Body() dto: SubmitLyricsDto,
  ) {
    return this.lyricsService.submitLyrics(user, trackId, dto);
  }

  @Post('track/:trackId/subtitles')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  submitSubtitle(
    @CurrentUser() user: AuthUser,
    @Param('trackId') trackId: string,
    @Body() dto: SubmitSubtitleDto,
  ) {
    return this.lyricsService.submitSubtitle(user, trackId, dto);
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
