import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Param,
  Body,
  Query,
  Header,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { LyricsFormat } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { LyricsService } from './lyrics.service';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

class SubmitLyricsDto {
  @IsOptional() @IsString() entryId?: string;
  @IsString() language: string;
  @IsOptional() @IsString() label?: string;
  @IsOptional() @IsEnum(LyricsFormat) format?: LyricsFormat;
  @IsString() @MinLength(2) @MaxLength(50000) content: string;
  @IsOptional() @IsBoolean() isTranslation?: boolean;
  @IsOptional() @IsString() titleHint?: string;
  @IsOptional() @IsString() artistHint?: string;
  @IsOptional() @IsString() licenseNote?: string;
}

@ApiTags('Lyrics')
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
  @UseGuards(OptionalJwtAuthGuard)
  submitLyrics(
    @CurrentUser() user: AuthUser | null,
    @Param('videoId') videoId: string,
    @Body() dto: SubmitLyricsDto,
  ) {
    return this.lyricsService.submitLyrics(user, videoId, dto);
  }

  @Put('video/:videoId')
  @UseGuards(OptionalJwtAuthGuard)
  replaceLyrics(
    @CurrentUser() user: AuthUser | null,
    @Param('videoId') videoId: string,
    @Body() dto: SubmitLyricsDto,
  ) {
    return this.lyricsService.submitLyrics(user, videoId, dto);
  }

  @Patch('video/:videoId')
  @UseGuards(OptionalJwtAuthGuard)
  updateLyrics(
    @CurrentUser() user: AuthUser | null,
    @Param('videoId') videoId: string,
    @Body() dto: SubmitLyricsDto,
  ) {
    return this.lyricsService.submitLyrics(user, videoId, dto);
  }
}
