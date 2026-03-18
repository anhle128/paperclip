import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Res,
  UsePipes,
} from '@nestjs/common';
import type { Response } from 'express';

import { CompanyMemberGuard } from '../../common/guards/company-member.guard.js';
import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/index.js';
import type { Actor } from '../../common/types/actor.types.js';
import { IssuesService } from './issues.service.js';
import { IssuesApprovalsService } from './issues-approvals.service.js';
import { linkIssueApprovalSchema, type LinkIssueApprovalDto } from './dto/link-issue-approval.dto.js';

@Controller()
export class IssuesApprovalsController {
  constructor(
    @Inject(IssuesService) private readonly issuesService: IssuesService,
    @Inject(IssuesApprovalsService) private readonly approvalsService: IssuesApprovalsService,
  ) {}

  @Get('issues/:id/approvals')
  async list(
    @Param('id') id: string,
    @CurrentActor() actor: Actor,
  ) {
    const issue = await this.issuesService.getById(id, actor);
    CompanyMemberGuard.assertCompanyAccess(actor, issue.companyId);
    return this.approvalsService.listApprovalsForIssue(issue.id);
  }

  @Post('issues/:id/approvals')
  @UsePipes(new ZodValidationPipe(linkIssueApprovalSchema))
  async link(
    @Param('id') id: string,
    @Body() dto: LinkIssueApprovalDto,
    @CurrentActor() actor: Actor,
    @Res() res: Response,
  ) {
    const issue = await this.issuesService.getById(id, actor);
    const result = await this.approvalsService.link(issue.id, dto.approvalId, actor);
    res.status(201).json(result.approvals);
  }

  @Delete('issues/:id/approvals/:approvalId')
  async unlink(
    @Param('id') id: string,
    @Param('approvalId') approvalId: string,
    @CurrentActor() actor: Actor,
  ) {
    const issue = await this.issuesService.getById(id, actor);
    await this.approvalsService.unlink(issue.id, approvalId, actor);
    return { ok: true };
  }
}
