import { Module } from '@nestjs/common';

import { AGENT_REPO, COMPANY_REPO } from '../../core/ports/index.js';
import { DrizzleAgentRepository, DrizzleCompanyRepository } from '../../infrastructure/database/index.js';
import { ApprovalsModule } from '../approvals/approvals.module.js';
import { SecretsModule } from '../secrets/secrets.module.js';
import { IssuesModule } from '../issues/issues.module.js';
import { AgentsController } from './agents.controller.js';
import { AgentsConfigController } from './agents-config.controller.js';
import { AgentsRuntimeController } from './agents-runtime.controller.js';
import { AgentsService } from './agents.service.js';
import { AgentsConfigService } from './agents-config.service.js';
import { AgentsRuntimeService } from './agents-runtime.service.js';
import { AgentsLifecycleService } from './agents-lifecycle.service.js';
import { AgentsHeartbeatRunsController } from './agents-heartbeat-runs.controller.js';
import { AgentsHeartbeatRunsService } from './agents-heartbeat-runs.service.js';
import { AgentsOrgSchedulerService } from './agents-org-scheduler.service.js';

@Module({
  imports: [ApprovalsModule, SecretsModule, IssuesModule],
  controllers: [AgentsController, AgentsConfigController, AgentsRuntimeController, AgentsHeartbeatRunsController],
  providers: [
    AgentsService,
    AgentsConfigService,
    AgentsRuntimeService,
    AgentsLifecycleService,
    AgentsHeartbeatRunsService,
    AgentsOrgSchedulerService,
    { provide: AGENT_REPO, useClass: DrizzleAgentRepository },
    { provide: COMPANY_REPO, useClass: DrizzleCompanyRepository },
  ],
  exports: [AgentsService, AgentsConfigService, AgentsRuntimeService],
})
export class AgentsModule {}
