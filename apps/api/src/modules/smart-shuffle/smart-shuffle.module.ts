import { Module } from '@nestjs/common';
import { SmartShuffleController } from './smart-shuffle.controller';
import { SmartShuffleService } from './smart-shuffle.service';
import { DiscoveryModule } from '../discovery/discovery.module';
import { TasteModule } from '../taste/taste.module';

@Module({
  imports: [DiscoveryModule, TasteModule],
  controllers: [SmartShuffleController],
  providers: [SmartShuffleService],
  exports: [SmartShuffleService],
})
export class SmartShuffleModule {}
