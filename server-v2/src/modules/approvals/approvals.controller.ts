import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
  NotFoundException,
} from '@nestjs/common';
import type { Response } from 'express';

import { BoardMutationGuard } from '../../common/guards/board-mutation.guard.js';
import { CompanyMemberGuard } from '../../common/guards/company-member.guard.js';
import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/index.js';
import type { Actor } from '../../common/types/actor.types.js';
import { ApprovalsService } from './approvals.service.js';
import {
  createApprovalSchema,
  type CreateApprovalDto,
  resolveApprovalSchema,
  type ResolveApprovalDto,
  requestApprovalRevisionSchema,
  type RequestApprovalRevisionDto,
  resubmitApprovalSchema,
  type ResubmitApprovalDto,
  addApprovalCommentSchema,
  type AddApprovalCommentDto,
} from './dto/index.js';

@Controller()
export class ApprovalsController {
  constructor(@Inject(ApprovalsService) private readonly approvalsService: ApprovalsService) {}

  @Get('companies/:companyId/approvals')
  @UseGuards(CompanyMemberGuard)
  list(
    @Param('companyId') companyId: string,
    @Query('status') status: string | undefined,
  ) {
    return this.approvalsService.list(companyId, status);
  }

  @Get('approvals/:id')
  async getById(
    @Param('id') id: string,
    @CurrentActor() actor: Actor,
  ) {
    const approval = await this.approvalsService.getById(id);
    CompanyMemberGuard.assertCompanyAccess(actor, approval.companyId);
    return approval;
  }

  @Post('companies/:companyId/approvals')
  @UseGuards(CompanyMemberGuard)
  async create(
    @Param('companyId') companyId: string,
    @Body(new ZodValidationPipe(createApprovalSchema)) dto: CreateApprovalDto,
    @CurrentActor() actor: Actor,
    @Res() res: Response,
  ) {
    const { issueIds, ...approvalInput } = dto;
    const approval = await this.approvalsService.create(
      companyId,
      {
        type: approvalInput.type,
        payload: approvalInput.payload,
        requestedByAgentId: approvalInput.requestedByAgentId ?? null,
      },
      actor,
      issueIds,
    );
    res.status(201).json(approval);
  }

  @Get('approvals/:id/issues')
  async listIssuesForApproval(
    @Param('id') id: string,
    @CurrentActor() actor: Actor,
  ) {
    const approval = await this.approvalsService.getRaw(id);
    if (!approval) throw new NotFoundException('Approval not found');
    CompanyMemberGuard.assertCompanyAccess(actor, approval.companyId);
    return this.approvalsService.listIssuesForApproval(id);
  }

  @Post('approvals/:id/approve')
  @UseGuards(BoardMutationGuard)
  async approve(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(resolveApprovalSchema)) dto: ResolveApprovalDto,
  ) {
    const { approval } = await this.approvalsService.approve(
      id,
      dto.decidedByUserId ?? 'board',
      dto.decisionNote,
    );
    return approval;
  }

  @Post('approvals/:id/reject')
  @UseGuards(BoardMutationGuard)
  async reject(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(resolveApprovalSchema)) dto: ResolveApprovalDto,
  ) {
    const { approval } = await this.approvalsService.reject(
      id,
      dto.decidedByUserId ?? 'board',
      dto.decisionNote,
    );
    return approval;
  }

  @Post('approvals/:id/request-revision')
  @UseGuards(BoardMutationGuard)
  async requestRevision(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(requestApprovalRevisionSchema)) dto: RequestApprovalRevisionDto,
  ) {
    return this.approvalsService.requestRevision(
      id,
      dto.decidedByUserId ?? 'board',
      dto.decisionNote,
    );
  }

  @Post('approvals/:id/resubmit')
  @UseGuards(CompanyMemberGuard)
  async resubmit(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(resubmitApprovalSchema)) dto: ResubmitApprovalDto,
    @CurrentActor() actor: Actor,
  ) {
    const raw = await this.approvalsService.getRaw(id);
    if (!raw) throw new NotFoundException('Approval not found');
    CompanyMemberGuard.assertCompanyAccess(actor, raw.companyId);
    return this.approvalsService.resubmit(id, dto.payload, actor);
  }

  @Get('approvals/:id/comments')
  async listComments(
    @Param('id') id: string,
    @CurrentActor() actor: Actor,
  ) {
    const raw = await this.approvalsService.getRaw(id);
    if (!raw) throw new NotFoundException('Approval not found');
    CompanyMemberGuard.assertCompanyAccess(actor, raw.companyId);
    return this.approvalsService.listComments(id);
  }

  @Post('approvals/:id/comments')
  async addComment(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addApprovalCommentSchema)) dto: AddApprovalCommentDto,
    @CurrentActor() actor: Actor,
    @Res() res: Response,
  ) {
    const raw = await this.approvalsService.getRaw(id);
    if (!raw) throw new NotFoundException('Approval not found');
    CompanyMemberGuard.assertCompanyAccess(actor, raw.companyId);
    const comment = await this.approvalsService.addComment(id, dto.body, actor);
    res.status(201).json(comment);
  }
}
