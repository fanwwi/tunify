import { Controller, Delete, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TasteService } from './taste.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Music Taste Profile')
@Controller('taste')
export class TasteController {
  constructor(private readonly taste: TasteService) {}

  @Get('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  getProfile(@CurrentUser() user: AuthUser) {
    return this.taste.getTasteProfile(user.id);
  }

  @Delete('reset')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  resetPersonalData(@CurrentUser() user: AuthUser) {
    return this.taste.resetPersonalData(user.id);
  }
}
