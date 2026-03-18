import { Controller, Get, Inject, Param } from '@nestjs/common';

import { DashboardService } from './dashboard.service.js';

@Controller('companies/:companyId/dashboard')
export class DashboardController {
  constructor(@Inject(DashboardService) private readonly dashboardService: DashboardService) {}

  @Get()
  getSummary(@Param('companyId') companyId: string) {
    return this.dashboardService.summary(companyId);
  }
}
