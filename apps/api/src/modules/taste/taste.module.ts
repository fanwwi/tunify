import { Module } from '@nestjs/common';
import { TasteController } from './taste.controller';
import { TasteService } from './taste.service';

@Module({
  controllers: [TasteController],
  providers: [TasteService],
  exports: [TasteService],
})
export class TasteModule {}
