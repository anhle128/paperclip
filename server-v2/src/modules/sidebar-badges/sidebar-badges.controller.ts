import { Controller, Get, Inject, Param } from '@nestjs/common';

import { CurrentActor } from '../../common/index.js';
import type { Actor } from '../../common/types/actor.types.js';
import { SidebarBadgesService } from './sidebar-badges.service.js';

@Controller('companies/:companyId/sidebar-badges')
export class SidebarBadgesController {
  constructor(@Inject(SidebarBadgesService) private readonly sidebarBadgesService: SidebarBadgesService) {}

  @Get()
  async getBadges(
    @Param('companyId') companyId: string,
    @CurrentActor() actor: Actor,
  ) {
    // Determine if actor can approve join requests
    // Simplified: board actors with local_implicit or instanceAdmin can approve joins
    // Full permission checking will be wired when AccessModule is available
    let canApproveJoins = false;
    if (actor.type === 'board') {
      canApproveJoins =
        actor.source === 'local_implicit' ||
        Boolean(actor.isInstanceAdmin);
    }

    return this.sidebarBadgesService.getBadges(companyId, canApproveJoins);
  }
}
