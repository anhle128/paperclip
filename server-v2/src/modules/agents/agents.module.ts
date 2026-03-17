import { Module } from '@nestjs/common';

import { AGENT_REPO } from '../../core/ports/index.js';
import { DrizzleAgentRepository } from '../../infrastructure/database/index.js';
import { AgentsController } from './agents.controller.js';
import { AgentsService } from './agents.service.js';

@Module({
  controllers: [AgentsController],
  providers: [
    AgentsService,
    { provide: AGENT_REPO, useClass: DrizzleAgentRepository },
  ],
  exports: [AgentsService],
})
export class AgentsModule {}
