import { Module } from '@nestjs/common';
import { ArtistStudioController } from './artist-studio.controller';
import { ArtistStudioService } from './artist-studio.service';

@Module({
  controllers: [ArtistStudioController],
  providers: [ArtistStudioService],
  exports: [ArtistStudioService],
})
export class ArtistStudioModule {}
