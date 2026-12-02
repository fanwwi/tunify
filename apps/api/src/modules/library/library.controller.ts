import { Controller, Get, Post, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { LibraryService } from './library.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Personal Library')
@Controller('library')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class LibraryController {
  constructor(private readonly libraryService: LibraryService) {}

  @Get()
  getOverview(@CurrentUser() user: AuthUser) {
    return this.libraryService.getOverview(user.id);
  }

  @Get('liked')
  getLiked(
    @CurrentUser() user: AuthUser,
    @Query('page') page = '1',
    @Query('limit') limit = '50',
  ) {
    return this.libraryService.getLikedTracks(
      user.id,
      Math.max(1, parseInt(page, 10) || 1),
      Math.min(100, Math.max(1, parseInt(limit, 10) || 50)),
    );
  }

  @Get('liked/ids')
  async getLikedIds(@CurrentUser() user: AuthUser) {
    const ids = await this.libraryService.getLikedIds(user.id);
    return { ids };
  }

  @Post('liked/:trackId')
  toggleLike(@CurrentUser() user: AuthUser, @Param('trackId') trackId: string) {
    return this.libraryService.toggleLikeTrack(user.id, trackId);
  }
}
