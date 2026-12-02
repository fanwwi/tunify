import { Module } from '@nestjs/common';
import { IngestionService } from './ingestion.service';
import { InternetArchiveProvider } from './providers/internet-archive.provider';
import { JamendoProvider } from './providers/jamendo.provider';
import { MusicBrainzProvider } from './providers/musicbrainz.provider';
import { ITunesCatalogProvider } from './providers/itunes-catalog.provider';
import { SpotifyMetadataProvider } from './providers/spotify-metadata.provider';
import { AudiusProvider } from './providers/audius.provider';

@Module({
  providers: [
    IngestionService,
    InternetArchiveProvider,
    JamendoProvider,
    MusicBrainzProvider,
    ITunesCatalogProvider,
    SpotifyMetadataProvider,
    AudiusProvider,
  ],
  exports: [
    IngestionService,
    InternetArchiveProvider,
    JamendoProvider,
    MusicBrainzProvider,
    ITunesCatalogProvider,
    SpotifyMetadataProvider,
    AudiusProvider,
  ],
})
export class IngestionModule {}
