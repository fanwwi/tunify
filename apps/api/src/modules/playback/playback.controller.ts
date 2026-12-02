import {
  Controller,
  Post,
  Get,
  Put,
  Delete,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PlaybackEventType } from '@prisma/client';
import { IsBoolean, IsEnum, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { PlaybackService } from './playback.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

class RecordPlaybackEventDto {
  @IsString() trackId: string;
  @IsEnum(PlaybackEventType) eventType: PlaybackEventType;
  @IsOptional() @IsNumber() @Min(0) positionMs?: number;
  @IsOptional() @IsNumber() @Min(0) durationPlayed?: number;
  @IsOptional() @IsString() contextType?: string;
  @IsOptional() @IsString() contextId?: string;
  @IsOptional() @IsString() sessionId?: string;
}

class SavePlaybackStateDto {
  @IsOptional() @IsString() lastTrackId?: string;
  @IsOptional() @IsNumber() @Min(0) lastPositionSec?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1) volume?: number;
  @IsOptional() @IsString() repeatMode?: string;
  @IsOptional() @IsBoolean() shuffle?: boolean;
}

@ApiTags('Playback & Telemetry')
@Controller('playback')
export class PlaybackController {
  constructor(private readonly playbackService: PlaybackService) {}

  @Post('event')
  @UseGuards(OptionalJwtAuthGuard)
  recordEvent(
    @CurrentUser() user: AuthUser | undefined,
    @Body() dto: RecordPlaybackEventDto,
  ) {
    return this.playbackService.recordEvent(user?.id, dto);
  }

  @Put('state')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  saveState(@CurrentUser() user: AuthUser, @Body() dto: SavePlaybackStateDto) {
    return this.playbackService.savePlaybackState(user.id, dto);
  }

  @Get('recent')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  getRecent(@CurrentUser() user: AuthUser, @Query('limit') limit = '30') {
    return this.playbackService.getRecentlyPlayed(
      user.id,
      Math.min(100, Math.max(1, parseInt(limit, 10) || 30)),
    );
  }

  @Delete('history')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  clearHistory(@CurrentUser() user: AuthUser) {
    return this.playbackService.clearHistory(user.id);
  }
}
