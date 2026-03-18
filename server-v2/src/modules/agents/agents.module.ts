import { Module } from '@nestjs/common';

import { AGENT_REPO, COMPANY_REPO } from '../../core/ports/index.js';
import { DrizzleAgentRepository, DrizzleCompanyRepository } from '../../infrastructure/database/index.js';
import { ApprovalsModule } from '../approvals/approvals.module.js';
import { SecretsModule } from '../secrets/secrets.module.js';
import { IssuesModule } from '../issues/issues.module.js';
import { AgentsController } from './agents.controller.js';
import { AgentsConfigController } from './agents-config.controller.js';
import { AgentsService } from './agents.service.js';
import { AgentsConfigService } from './agents-config.service.js';

@Module({
  imports: [ApprovalsModule, SecretsModule, IssuesModule],
  controllers: [AgentsController, AgentsConfigController],
  providers: [
    AgentsService,
    AgentsConfigService,
    { provide: AGENT_REPO, useClass: DrizzleAgentRepository },
    { provide: COMPANY_REPO, useClass: DrizzleCompanyRepository },
  ],
  exports: [AgentsService, AgentsConfigService],
})
export class AgentsModule {}
