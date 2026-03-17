import { Module } from '@nestjs/common';

import { SIDEBAR_BADGES_REPO, DASHBOARD_REPO } from '../../core/ports/index.js';
import { DrizzleSidebarBadgesRepository } from '../../infrastructure/database/index.js';
import { DrizzleDashboardRepository } from '../../infrastructure/database/index.js';
import { SidebarBadgesController } from './sidebar-badges.controller.js';
import { SidebarBadgesService } from './sidebar-badges.service.js';

@Module({
  controllers: [SidebarBadgesController],
  providers: [
    SidebarBadgesService,
    { provide: SIDEBAR_BADGES_REPO, useClass: DrizzleSidebarBadgesRepository },
    { provide: DASHBOARD_REPO, useClass: DrizzleDashboardRepository },
  ],
})
export class SidebarBadgesModule {}
