import { Module } from '@nestjs/common';

import { ACCESS_REPO } from '../../core/ports/index.js';
import { DrizzleAccessRepository } from '../../infrastructure/database/index.js';
import { AccessController } from './access.controller.js';
import { InviteService } from './services/invite.service.js';
import { SkillsService } from './services/skills.service.js';

@Module({
  controllers: [AccessController],
  providers: [
    InviteService,
    SkillsService,
    { provide: ACCESS_REPO, useClass: DrizzleAccessRepository },
  ],
  exports: [InviteService],
})
export class AccessModule {}
