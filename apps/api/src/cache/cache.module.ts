import { Global, Module } from '@nestjs/common';
import { CacheService } from './cache.service';
import { CacheInvalidatorService } from './cache-invalidator.service';

@Global()
@Module({
  providers: [CacheService, CacheInvalidatorService],
  exports: [CacheService, CacheInvalidatorService],
})
export class CacheModule {}
