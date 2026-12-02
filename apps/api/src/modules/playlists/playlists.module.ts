import { Module } from '@nestjs/common';
import { PlaylistsController } from './playlists.controller';
import { PlaylistsService } from './playlists.service';
import { PlaylistsGateway } from './playlists.gateway';

@Module({
  controllers: [PlaylistsController],
  providers: [PlaylistsService, PlaylistsGateway],
  exports: [PlaylistsService],
})
export class PlaylistsModule {}
