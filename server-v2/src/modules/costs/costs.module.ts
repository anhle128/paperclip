import { Module } from '@nestjs/common';

import { COST_REPO } from '../../core/ports/index.js';
import { DrizzleCostRepository } from '../../infrastructure/database/index.js';
import { CostsController } from './costs.controller.js';
import { CostsService } from './costs.service.js';

@Module({
  controllers: [CostsController],
  providers: [
    CostsService,
    { provide: COST_REPO, useClass: DrizzleCostRepository },
  ],
  exports: [CostsService],
})
export class CostsModule {}
