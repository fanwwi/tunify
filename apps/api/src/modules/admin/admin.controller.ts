import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ContentStatus, ReportStatus, Role } from '@prisma/client';
import { IsArray, IsBoolean, IsEnum, IsNumber, IsOptional, IsString } from 'class-validator';
import { AdminService } from './admin.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

class AdminUpdateUserDto {
  @IsOptional() @IsEnum(Role) role?: Role;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

class AdminUpdateArtistDto {
  @IsOptional() @IsBoolean() verified?: boolean;
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() bio?: string;
}

class AdminStatusDto {
  @IsEnum(ContentStatus) status: ContentStatus;
}

class AdminCreateGenreDto {
  @IsString() name: string;
  @IsOptional() @IsString() color?: string;
  @IsOptional() @IsString() description?: string;
}

class AdminReviewReleaseDto {
  @IsString() decision: 'APPROVE' | 'REJECT';
  @IsOptional() @IsString() reviewNotes?: string;
}

class AdminTriggerIngestionDto {
  @IsOptional() @IsString() providerKey?: string;
  @IsOptional() @IsNumber() limit?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) genres?: string[];
}

class AdminResolveReportDto {
  @IsEnum(ReportStatus) status: ReportStatus;
  @IsOptional() @IsString() resolution?: string;
}

@ApiTags('Admin Dashboard')
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@ApiBearerAuth()
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('analytics')
  getAnalytics() {
    return this.adminService.getPlatformAnalytics();
  }

  @Get('users')
  listUsers(@Query('q') q?: string, @Query('page') page = '1') {
    return this.adminService.listUsers(q, parseInt(page, 10) || 1);
  }

  @Patch('users/:id')
  updateUser(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body() dto: AdminUpdateUserDto,
  ) {
    return this.adminService.updateUser(admin.id, id, dto);
  }

  @Get('artists')
  listArtists(@Query('page') page = '1') {
    return this.adminService.listArtists(parseInt(page, 10) || 1);
  }

  @Patch('artists/:id')
  updateArtist(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body() dto: AdminUpdateArtistDto,
  ) {
    return this.adminService.updateArtist(admin.id, id, dto);
  }

  @Get('tracks')
  listTracks(
    @Query('status') status?: ContentStatus,
    @Query('q') q?: string,
    @Query('page') page = '1',
  ) {
    return this.adminService.listTracks(status, q, parseInt(page, 10) || 1);
  }

  @Patch('tracks/:id/status')
  updateTrackStatus(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body() dto: AdminStatusDto,
  ) {
    return this.adminService.updateTrackStatus(admin.id, id, dto.status);
  }

  @Delete('tracks/:id')
  deleteTrack(@CurrentUser() admin: AuthUser, @Param('id') id: string) {
    return this.adminService.deleteTrack(admin.id, id);
  }

  @Get('albums')
  listAlbums(@Query('page') page = '1') {
    return this.adminService.listAlbums(parseInt(page, 10) || 1);
  }

  @Patch('albums/:id/status')
  updateAlbumStatus(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body() dto: AdminStatusDto,
  ) {
    return this.adminService.updateAlbumStatus(admin.id, id, dto.status);
  }

  @Post('genres')
  createGenre(@CurrentUser() admin: AuthUser, @Body() dto: AdminCreateGenreDto) {
    return this.adminService.createGenre(admin.id, dto);
  }

  @Delete('genres/:id')
  deleteGenre(@CurrentUser() admin: AuthUser, @Param('id') id: string) {
    return this.adminService.deleteGenre(admin.id, id);
  }

  @Get('playlists')
  listPlaylists(@Query('page') page = '1') {
    return this.adminService.listPlaylists(parseInt(page, 10) || 1);
  }

  @Patch('playlists/:id')
  updatePlaylist(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body() dto: { isEditorial?: boolean; isPublic?: boolean },
  ) {
    return this.adminService.updatePlaylistModeration(admin.id, id, dto);
  }

  @Get('releases')
  listReleases() {
    return this.adminService.listPendingReleases();
  }

  @Post('releases/:id/review')
  reviewRelease(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body() dto: AdminReviewReleaseDto,
  ) {
    return this.adminService.reviewRelease(admin.id, id, dto);
  }

  @Get('ingestion')
  getIngestion() {
    return this.adminService.getIngestionOverview();
  }

  @Post('ingestion/run')
  triggerIngestion(@CurrentUser() admin: AuthUser, @Body() dto: AdminTriggerIngestionDto) {
    return this.adminService.triggerIngestion(admin.id, dto);
  }

  @Get('reports')
  listReports(@Query('status') status?: ReportStatus) {
    return this.adminService.listReports(status);
  }

  @Patch('reports/:id')
  resolveReport(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body() dto: AdminResolveReportDto,
  ) {
    return this.adminService.resolveReport(admin.id, id, dto);
  }

  @Get('audit-logs')
  listAuditLogs(@Query('page') page = '1') {
    return this.adminService.listAuditLogs(parseInt(page, 10) || 1);
  }
}
