import { Module } from '@nestjs/common';

import { ASSET_REPO } from '../../core/ports/asset.repository.js';
import { DrizzleAssetRepository } from '../../infrastructure/database/drizzle-asset.repository.js';
import { AssetsController } from './assets.controller.js';
import { AssetsService } from './assets.service.js';

@Module({
  controllers: [AssetsController],
  providers: [
    AssetsService,
    { provide: ASSET_REPO, useClass: DrizzleAssetRepository },
  ],
  exports: [AssetsService],
})
export class AssetsModule {}
