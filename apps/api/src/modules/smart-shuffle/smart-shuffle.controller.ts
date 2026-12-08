import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RecommendationFeedbackAction } from '@prisma/client';
import { IsArray, IsEnum, IsOptional, IsString } from 'class-validator';
import { SmartShuffleMode, SmartShuffleService } from './smart-shuffle.service';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

class NextShuffleDto {
  @IsOptional() @IsString() mode?: SmartShuffleMode;
  @IsOptional() @IsString() genre?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) excludeVideoIds?: string[];
}

class SimilarSongsDto {
  @IsString() videoId: string;
  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsString() artist?: string;
  @IsOptional() @IsString() channelId?: string;
  @IsOptional() @IsString() genre?: string;
  @IsOptional() @IsString() countryCode?: string;
  @IsOptional() @IsString() language?: string;
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) excludeVideoIds?: string[];
}

class FeedbackDto {
  @IsString() videoId: string;
  @IsOptional() @IsString() mode?: string;
  @IsEnum(RecommendationFeedbackAction) action: RecommendationFeedbackAction;
  @IsOptional() @IsString() reason?: string;
}

@ApiTags('Smart Shuffle & Personal Recommendations')
@Controller('smart-shuffle')
export class SmartShuffleController {
  constructor(private readonly smartShuffle: SmartShuffleService) {}

  @Get('modes')
  getModes() {
    return this.smartShuffle.getModes();
  }

  @Get('generate')
  @UseGuards(OptionalJwtAuthGuard)
  generate(
    @CurrentUser() user: AuthUser | undefined,
    @Query('mode') mode: SmartShuffleMode = 'my_taste',
    @Query('genre') genre?: string,
    @Query('limit') limit = '20',
  ) {
    return this.smartShuffle.generateQueue({
      userId: user?.id,
      mode,
      genre,
      limit: parseInt(limit, 10) || 20,
    });
  }

  @Post('next')
  @UseGuards(OptionalJwtAuthGuard)
  nextBatch(@CurrentUser() user: AuthUser | undefined, @Body() dto: NextShuffleDto) {
    return this.smartShuffle.generateQueue({
      userId: user?.id,
      mode: dto.mode || 'my_taste',
      genre: dto.genre,
      excludeVideoIds: dto.excludeVideoIds,
      limit: 12,
      isNextExtension: true,
    });
  }

  @Post('feedback')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  recordFeedback(@CurrentUser() user: AuthUser, @Body() dto: FeedbackDto) {
    return this.smartShuffle.recordFeedback(user.id, dto);
  }

  @Get('recommended-for-you')
  @UseGuards(OptionalJwtAuthGuard)
  recommendedForYou(@CurrentUser() user: AuthUser | undefined, @Query('limit') limit = '12') {
    return this.smartShuffle.getRecommendedForYou(user?.id, parseInt(limit, 10) || 12);
  }

  @Get('discover-weekly')
  @UseGuards(OptionalJwtAuthGuard)
  discoverWeekly(@CurrentUser() user: AuthUser | undefined, @Query('limit') limit = '16') {
    return this.smartShuffle.getDiscoverWeekly(user?.id, parseInt(limit, 10) || 16);
  }

  @Post('similar')
  @UseGuards(OptionalJwtAuthGuard)
  similarSongs(@CurrentUser() user: AuthUser | undefined, @Body() dto: SimilarSongsDto) {
    return this.smartShuffle.getSimilarSongs({
      userId: user?.id,
      videoId: dto.videoId,
      title: dto.title,
      artist: dto.artist,
      channelId: dto.channelId,
      genre: dto.genre,
      countryCode: dto.countryCode,
      language: dto.language,
      category: dto.category,
      excludeVideoIds: dto.excludeVideoIds,
      limit: 12,
    });
  }
}
