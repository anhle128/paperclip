import { Module } from '@nestjs/common';

import { DASHBOARD_REPO } from '../../core/ports/index.js';
import { DrizzleDashboardRepository } from '../../infrastructure/database/index.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';

@Module({
  controllers: [DashboardController],
  providers: [
    DashboardService,
    { provide: DASHBOARD_REPO, useClass: DrizzleDashboardRepository },
  ],
})
export class DashboardModule {}
