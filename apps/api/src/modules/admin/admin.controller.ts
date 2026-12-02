import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ReportStatus, Role } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional, IsString } from 'class-validator';
import { AdminService } from './admin.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

class AdminUpdateUserDto {
  @IsOptional() @IsEnum(Role) role?: Role;
  @IsOptional() @IsBoolean() isActive?: boolean;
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

  @Post('cache/clear')
  clearAllPublicLegacy(@CurrentUser() admin: AuthUser) {
    return this.adminService.clearCacheScope(admin.id, 'public');
  }

  @Post('cache/clear-search')
  clearSearchCache(@CurrentUser() admin: AuthUser) {
    return this.adminService.clearCacheScope(admin.id, 'search');
  }

  @Post('cache/clear-discovery')
  clearDiscoveryCache(@CurrentUser() admin: AuthUser) {
    return this.adminService.clearCacheScope(admin.id, 'discovery');
  }

  @Post('cache/clear-recommendations')
  clearRecommendationsCache(@CurrentUser() admin: AuthUser) {
    return this.adminService.clearCacheScope(admin.id, 'recommendations');
  }

  @Post('cache/clear-expired')
  clearExpiredCache(@CurrentUser() admin: AuthUser) {
    return this.adminService.clearCacheScope(admin.id, 'expired');
  }

  @Post('cache/clear-public')
  clearPublicCache(@CurrentUser() admin: AuthUser) {
    return this.adminService.clearCacheScope(admin.id, 'public');
  }
}
