import {
  Controller,
  Get,
  Post,
  Param,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Query,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import fs from 'fs';
import { StorageService } from './storage.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';

@ApiTags('Image Storage')
@Controller('storage')
export class StorageController {
  constructor(private readonly storage: StorageService) {}

  @Post('upload')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 8 * 1024 * 1024 } }))
  async upload(
    @UploadedFile() file: Express.Multer.File,
    @Query('folder') folder: 'avatars' | 'playlists' = 'playlists',
    @CurrentUser() user: AuthUser,
  ) {
    if (!['avatars', 'playlists'].includes(folder)) {
      throw new BadRequestException('Invalid folder: only avatars and playlists image uploads are allowed');
    }
    return this.storage.uploadFile({
      file,
      folder,
      kind: 'image',
      uploadedById: user.id,
    });
  }

  @Get('file/:folder/:filename')
  async serveFile(
    @Param('folder') folder: string,
    @Param('filename') filename: string,
    @Res() res: Response,
  ) {
    if (!['avatars', 'playlists'].includes(folder)) {
      throw new BadRequestException('Invalid folder');
    }
    const key = `${folder}/${filename}`;
    const { filePath, size, mimeType } = await this.storage.getLocalFileMeta(key);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Length', size);
    res.setHeader('Cache-Control', 'public, max-age=604800');
    fs.createReadStream(filePath).pipe(res);
  }
}
