import {
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
} from '@nestjs/common';

import { CompanyMemberGuard } from '../../common/guards/company-member.guard.js';
import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import type { Actor } from '../../common/types/actor.types.js';
import { IssuesService } from './issues.service.js';
import { IssuesExtrasService } from './issues-extras.service.js';

@Controller()
export class IssuesExtrasController {
  constructor(
    @Inject(IssuesService) private readonly issuesService: IssuesService,
    @Inject(IssuesExtrasService) private readonly extrasService: IssuesExtrasService,
  ) {}

  @Get('issues/:id/heartbeat-context')
  async heartbeatContext(
    @Param('id') id: string,
    @Query('wakeCommentId') wakeCommentId: string | undefined,
    @CurrentActor() actor: Actor,
  ) {
    const issue = await this.issuesService.getById(id, actor);
    CompanyMemberGuard.assertCompanyAccess(actor, issue.companyId);

    const trimmed = typeof wakeCommentId === 'string' && wakeCommentId.trim().length > 0
      ? wakeCommentId.trim()
      : null;

    return this.extrasService.getHeartbeatContext(issue, trimmed);
  }

  @Post('issues/:id/read')
  async markRead(
    @Param('id') id: string,
    @CurrentActor() actor: Actor,
  ) {
    const issue = await this.issuesService.getById(id, actor);
    CompanyMemberGuard.assertCompanyAccess(actor, issue.companyId);
    return this.extrasService.markRead(issue, actor);
  }
}
