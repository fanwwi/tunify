import {
  Controller,
  Get,
  Patch,
  Post,
  Delete,
  Param,
  Body,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { IsArray, IsBoolean, IsEnum, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ReportTargetType } from '@prisma/client';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

class UpdateProfileDto {
  @IsOptional() @IsString() @MaxLength(30) username?: string;
  @IsOptional() @IsString() @MaxLength(60) displayName?: string;
  @IsOptional() @IsString() @MaxLength(500) bio?: string;
  @IsOptional() @IsString() @MaxLength(60) country?: string;
  @IsOptional() @IsString() @MaxLength(200) website?: string;
  @IsOptional() @IsBoolean() isPublic?: boolean;
}

class UpdatePreferencesDto {
  @IsOptional() @IsString() countryCode?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) preferredLanguages?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) preferredRegions?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) favoriteGenres?: string[];
  @IsOptional() @IsBoolean() explicitFilter?: boolean;
  @IsOptional() @IsBoolean() autoplay?: boolean;
  @IsOptional() @IsNumber() @Min(0) @Max(1) volume?: number;
  @IsOptional() @IsString() repeatMode?: string;
  @IsOptional() @IsBoolean() shuffle?: boolean;
  @IsOptional() @IsString() smartShuffleMode?: string;
}

class CreateReportDto {
  @IsEnum(ReportTargetType) targetType: ReportTargetType;
  @IsString() targetId: string;
  @IsString() @MaxLength(200) reason: string;
  @IsOptional() @IsString() @MaxLength(1000) details?: string;
}

@ApiTags('Users & Profiles')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me/preferences')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  getPreferences(@CurrentUser() user: AuthUser) {
    return this.usersService.getPreferences(user.id);
  }

  @Patch('me/preferences')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  updatePreferences(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdatePreferencesDto,
  ) {
    return this.usersService.updatePreferences(user.id, dto);
  }

  @Patch('me/profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  updateProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.usersService.updateProfile(user.id, dto);
  }

  @Post('me/avatar')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 8 * 1024 * 1024 } }))
  uploadAvatar(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.usersService.uploadAvatar(user.id, file);
  }

  @Post(':id/follow')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  toggleFollow(@CurrentUser() user: AuthUser, @Param('id') targetId: string) {
    return this.usersService.toggleFollowUser(user.id, targetId);
  }

  @Post('reports')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  createReport(@CurrentUser() user: AuthUser, @Body() dto: CreateReportDto) {
    return this.usersService.createReport(user.id, dto);
  }

  @Delete('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async deleteAccount(
    @CurrentUser() user: AuthUser,
    @Body() body: { password?: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.usersService.deleteAccount(user.id, body?.password);
    res.clearCookie('sonora_access_token', { path: '/' });
    res.clearCookie('sonora_refresh_token', { path: '/api/auth' });
    return result;
  }

  @Get(':username')
  @UseGuards(OptionalJwtAuthGuard)
  getProfile(@Param('username') username: string, @CurrentUser() viewer?: AuthUser) {
    return this.usersService.getPublicProfile(username, viewer?.id);
  }
}
