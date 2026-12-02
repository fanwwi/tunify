import {
  Controller,
  Get,
  Post,
  Param,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Query,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import fs from 'fs';
import { StorageService } from './storage.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';

@ApiTags('Storage & Media Streaming')
@Controller('storage')
export class StorageController {
  constructor(private readonly storage: StorageService) {}

  @Post('upload')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 50 * 1024 * 1024 } }))
  async upload(
    @UploadedFile() file: Express.Multer.File,
    @Query('kind') kind: 'audio' | 'image' = 'image',
    @Query('folder') folder: 'audio' | 'covers' | 'avatars' | 'playlists' = 'covers',
    @CurrentUser() user: AuthUser,
  ) {
    if (!['audio', 'image'].includes(kind)) {
      throw new BadRequestException('Invalid kind: must be audio or image');
    }
    if (!['audio', 'covers', 'avatars', 'playlists'].includes(folder)) {
      throw new BadRequestException('Invalid folder');
    }
    return this.storage.uploadFile({
      file,
      folder,
      kind,
      uploadedById: user.id,
    });
  }

  /**
   * HTTP Range-request enabled audio streaming endpoint for locally stored audio files.
   */
  @Get('stream/:folder/:filename')
  async streamAudio(
    @Param('folder') folder: string,
    @Param('filename') filename: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const key = `${folder}/${filename}`;
    const { filePath, size, mimeType } = await this.storage.getLocalFileMeta(key);
    const range = req.headers.range;

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'public, max-age=86400');

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : Math.min(start + 1024 * 1024 - 1, size - 1);

      if (Number.isNaN(start) || start < 0 || start >= size || end >= size || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${size}`).end();
        return;
      }

      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
      res.setHeader('Content-Length', chunkSize);
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.status(200);
    res.setHeader('Content-Length', size);
    fs.createReadStream(filePath).pipe(res);
  }

  @Get('file/:folder/:filename')
  async serveFile(
    @Param('folder') folder: string,
    @Param('filename') filename: string,
    @Res() res: Response,
  ) {
    const key = `${folder}/${filename}`;
    const { filePath, size, mimeType } = await this.storage.getLocalFileMeta(key);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Length', size);
    res.setHeader('Cache-Control', 'public, max-age=604800');
    fs.createReadStream(filePath).pipe(res);
  }
}
