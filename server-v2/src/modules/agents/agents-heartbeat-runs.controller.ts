import {
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import { BoardMutationGuard } from '../../common/guards/board-mutation.guard.js';
import { CompanyMemberGuard } from '../../common/guards/company-member.guard.js';
import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import type { Actor } from '../../common/types/actor.types.js';
import { AgentsHeartbeatRunsService } from './agents-heartbeat-runs.service.js';
import { AgentsOrgSchedulerService } from './agents-org-scheduler.service.js';

@Controller()
export class AgentsHeartbeatRunsController {
  constructor(
    @Inject(AgentsHeartbeatRunsService)
    private readonly heartbeatRunsService: AgentsHeartbeatRunsService,
    @Inject(AgentsOrgSchedulerService)
    private readonly orgSchedulerService: AgentsOrgSchedulerService,
  ) {}

  /** GET /companies/:companyId/heartbeat-runs */
  @Get('companies/:companyId/heartbeat-runs')
  @UseGuards(CompanyMemberGuard)
  listCompanyRuns(
    @Param('companyId') companyId: string,
    @Query('agentId') agentId?: string,
    @Query('limit') limit?: string,
  ) {
    return this.heartbeatRunsService.listCompanyRuns(companyId, agentId, limit);
  }

  /** GET /heartbeat-runs/:runId */
  @Get('heartbeat-runs/:runId')
  async getRun(
    @Param('runId') runId: string,
    @CurrentActor() actor: Actor,
  ) {
    const { run, redacted } = await this.heartbeatRunsService.getRun(runId);
    CompanyMemberGuard.assertCompanyAccess(actor, run.companyId);
    return redacted;
  }

  /** POST /heartbeat-runs/:runId/cancel */
  @Post('heartbeat-runs/:runId/cancel')
  @UseGuards(BoardMutationGuard)
  cancelRun(
    @Param('runId') runId: string,
    @CurrentActor() actor: Actor,
  ) {
    return this.heartbeatRunsService.cancelRun(runId, actor);
  }

  /** GET /heartbeat-runs/:runId/events */
  @Get('heartbeat-runs/:runId/events')
  async listRunEvents(
    @Param('runId') runId: string,
    @Query('afterSeq') afterSeq?: string,
    @Query('limit') limit?: string,
    @CurrentActor() actor?: Actor,
  ) {
    const { companyId, events } = await this.heartbeatRunsService.listRunEvents(runId, afterSeq, limit);
    CompanyMemberGuard.assertCompanyAccess(actor!, companyId);
    return events;
  }

  /** GET /heartbeat-runs/:runId/log */
  @Get('heartbeat-runs/:runId/log')
  async readRunLog(
    @Param('runId') runId: string,
    @Query('offset') offset?: string,
    @Query('limitBytes') limitBytes?: string,
    @CurrentActor() actor?: Actor,
  ) {
    const { companyId, result } = await this.heartbeatRunsService.readRunLog(runId, offset, limitBytes);
    CompanyMemberGuard.assertCompanyAccess(actor!, companyId);
    return result;
  }

  /** GET /companies/:companyId/live-runs */
  @Get('companies/:companyId/live-runs')
  @UseGuards(CompanyMemberGuard)
  listLiveRuns(
    @Param('companyId') companyId: string,
    @Query('minCount') minCount?: string,
  ) {
    return this.heartbeatRunsService.listLiveRuns(companyId, minCount);
  }

  /** GET /issues/:issueId/live-runs */
  @Get('issues/:issueId/live-runs')
  async listIssueLiveRuns(
    @Param('issueId') issueId: string,
    @CurrentActor() actor: Actor,
  ) {
    const { companyId, runs } = await this.heartbeatRunsService.listIssueLiveRuns(issueId);
    CompanyMemberGuard.assertCompanyAccess(actor, companyId);
    return runs;
  }

  /** GET /issues/:issueId/active-run */
  @Get('issues/:issueId/active-run')
  async getActiveRun(
    @Param('issueId') issueId: string,
    @CurrentActor() actor: Actor,
  ) {
    const { companyId, result } = await this.heartbeatRunsService.getActiveRun(issueId);
    CompanyMemberGuard.assertCompanyAccess(actor, companyId);
    return result;
  }

  /** GET /companies/:companyId/org */
  @Get('companies/:companyId/org')
  @UseGuards(CompanyMemberGuard)
  getOrgChart(@Param('companyId') companyId: string) {
    return this.orgSchedulerService.getOrgChart(companyId);
  }

  /** GET /instance/scheduler-heartbeats */
  @Get('instance/scheduler-heartbeats')
  @UseGuards(BoardMutationGuard)
  getSchedulerHeartbeats(@CurrentActor() actor: Actor) {
    return this.orgSchedulerService.getSchedulerHeartbeats(actor);
  }
}
