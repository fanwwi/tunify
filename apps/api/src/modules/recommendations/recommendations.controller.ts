import { Controller, Get, Post, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RecommendationFeedback } from '@prisma/client';
import { IsEnum } from 'class-validator';
import { RecommendationsService } from './recommendations.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

class FeedbackDto {
  @IsEnum(RecommendationFeedback)
  feedback: RecommendationFeedback;
}

@ApiTags('Recommendations')
@Controller('recommendations')
export class RecommendationsController {
  constructor(private readonly recommendationsService: RecommendationsService) {}

  @Get('for-you')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  getForYou(@CurrentUser() user: AuthUser, @Query('limit') limit = '20') {
    return this.recommendationsService.getPersonalizedRecommendations(
      user.id,
      Math.min(50, Math.max(1, parseInt(limit, 10) || 20)),
    );
  }

  @Get('discover-weekly')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  getDiscoverWeekly(@CurrentUser() user: AuthUser) {
    return this.recommendationsService.getDiscoverWeekly(user.id);
  }

  @Get('daily-mixes')
  @UseGuards(OptionalJwtAuthGuard)
  getDailyMixes(@CurrentUser() user?: AuthUser) {
    return this.recommendationsService.getDailyMixes(user?.id);
  }

  @Get('artists')
  @UseGuards(OptionalJwtAuthGuard)
  getRecommendedArtists(@CurrentUser() user?: AuthUser, @Query('limit') limit = '10') {
    return this.recommendationsService.getRecommendedArtists(
      user?.id,
      Math.min(30, parseInt(limit, 10) || 10),
    );
  }

  @Get('similar/:trackId')
  getSimilar(@Param('trackId') trackId: string, @Query('limit') limit = '10') {
    return this.recommendationsService.getSimilarTracks(
      trackId,
      Math.min(30, parseInt(limit, 10) || 10),
    );
  }

  @Get('radio/track/:trackId')
  getTrackRadio(@Param('trackId') trackId: string) {
    return this.recommendationsService.getTrackRadio(trackId);
  }

  @Get('radio/artist/:artistId')
  getArtistRadio(@Param('artistId') artistId: string) {
    return this.recommendationsService.getArtistRadio(artistId);
  }

  @Post('feedback/:trackId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  recordFeedback(
    @CurrentUser() user: AuthUser,
    @Param('trackId') trackId: string,
    @Body() dto: FeedbackDto,
  ) {
    return this.recommendationsService.recordFeedback(user.id, trackId, dto.feedback);
  }
}
