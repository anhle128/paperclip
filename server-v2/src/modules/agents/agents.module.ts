import { Module } from '@nestjs/common';

import { AGENT_REPO, COMPANY_REPO } from '../../core/ports/index.js';
import { DrizzleAgentRepository, DrizzleCompanyRepository } from '../../infrastructure/database/index.js';
import { ApprovalsModule } from '../approvals/approvals.module.js';
import { SecretsModule } from '../secrets/secrets.module.js';
import { AgentsController } from './agents.controller.js';
import { AgentsService } from './agents.service.js';

@Module({
  imports: [ApprovalsModule, SecretsModule],
  controllers: [AgentsController],
  providers: [
    AgentsService,
    { provide: AGENT_REPO, useClass: DrizzleAgentRepository },
    { provide: COMPANY_REPO, useClass: DrizzleCompanyRepository },
  ],
  exports: [AgentsService],
})
export class AgentsModule {}
