import { Controller, Get, Param } from '@nestjs/common';

import { DashboardService } from './dashboard.service.js';

@Controller('companies/:companyId/dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  getSummary(@Param('companyId') companyId: string) {
    return this.dashboardService.summary(companyId);
  }
}
