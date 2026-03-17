import { Module } from '@nestjs/common';

import { ACCESS_REPO, AGENT_REPO, ACTIVITY_REPO } from '../../core/ports/index.js';
import { DrizzleAccessRepository, DrizzleAgentRepository, DrizzleActivityRepository } from '../../infrastructure/database/index.js';
import { AccessController } from './access.controller.js';
import { AccessMembershipController } from './access-membership.controller.js';
import { InviteService } from './services/invite.service.js';
import { MembershipService } from './services/membership.service.js';
import { BoardClaimService } from './services/board-claim.service.js';
import { RoleService } from './services/role.service.js';
import { SkillsService } from './services/skills.service.js';

@Module({
  controllers: [AccessController, AccessMembershipController],
  providers: [
    InviteService,
    MembershipService,
    BoardClaimService,
    RoleService,
    SkillsService,
    { provide: ACCESS_REPO, useClass: DrizzleAccessRepository },
    { provide: AGENT_REPO, useClass: DrizzleAgentRepository },
    { provide: ACTIVITY_REPO, useClass: DrizzleActivityRepository },
  ],
  exports: [InviteService, MembershipService, BoardClaimService],
})
export class AccessModule {}
