import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsNumber, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { RoomsService } from './rooms.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

class CreateRoomDto {
  @IsString() @MinLength(2) @MaxLength(80) name: string;
  @IsOptional() @IsString() @MaxLength(300) description?: string;
  @IsOptional() @IsBoolean() isPublic?: boolean;
  @IsOptional() @IsBoolean() allowGuestControls?: boolean;
  @IsOptional() @IsString() initialTrackId?: string;
}

class UpdatePlaybackDto {
  @IsOptional() @IsBoolean() isPlaying?: boolean;
  @IsOptional() @IsNumber() positionMs?: number;
  @IsOptional() @IsString() trackId?: string;
}

class QueueAddDto {
  @IsString() trackId: string;
}

class UpdateRoomSettingsDto {
  @IsOptional() @IsString() @MaxLength(80) name?: string;
  @IsOptional() @IsBoolean() isPublic?: boolean;
  @IsOptional() @IsBoolean() allowGuestControls?: boolean;
}

@ApiTags('Social Listening Rooms')
@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get()
  listPublic() {
    return this.roomsService.listPublicRooms();
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateRoomDto) {
    return this.roomsService.createRoom(user.id, dto);
  }

  @Get(':code')
  getRoom(@Param('code') code: string) {
    return this.roomsService.getRoomStateByCode(code);
  }

  @Post(':code/join')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  join(@Param('code') code: string, @CurrentUser() user: AuthUser) {
    return this.roomsService.joinRoom(code, user.id);
  }

  @Post(':code/playback')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  updatePlayback(
    @Param('code') code: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdatePlaybackDto,
  ) {
    return this.roomsService.updatePlayback(code, user.id, dto);
  }

  @Post(':code/next')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  next(@Param('code') code: string, @CurrentUser() user: AuthUser) {
    return this.roomsService.advanceNextTrack(code, user.id);
  }

  @Post(':code/queue')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  addQueue(
    @Param('code') code: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: QueueAddDto,
  ) {
    return this.roomsService.addToQueue(code, user.id, dto.trackId);
  }

  @Delete(':code/queue/:itemId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  removeQueue(
    @Param('code') code: string,
    @Param('itemId') itemId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.roomsService.removeQueueItem(code, itemId, user.id);
  }

  @Patch(':code/settings')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  updateSettings(
    @Param('code') code: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateRoomSettingsDto,
  ) {
    return this.roomsService.updateSettings(code, user.id, dto);
  }
}
