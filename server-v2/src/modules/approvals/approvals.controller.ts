import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
  UsePipes,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Response } from 'express';

import { BoardMutationGuard } from '../../common/guards/board-mutation.guard.js';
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
  constructor(private readonly approvalsService: ApprovalsService) {}

  /** Asserts the actor has access to the given companyId */
  private assertCompanyAccess(actor: Actor, companyId: string) {
    if (actor.source === 'local_implicit' || actor.isInstanceAdmin) return;
    if (!actor.companyIds?.includes(companyId)) {
      throw new ForbiddenException('No access to this company');
    }
  }

  @Get('companies/:companyId/approvals')
  list(
    @Param('companyId') companyId: string,
    @Query('status') status: string | undefined,
    @CurrentActor() actor: Actor,
  ) {
    this.assertCompanyAccess(actor, companyId);
    return this.approvalsService.list(companyId, status);
  }

  @Get('approvals/:id')
  async getById(
    @Param('id') id: string,
    @CurrentActor() actor: Actor,
  ) {
    const approval = await this.approvalsService.getById(id);
    this.assertCompanyAccess(actor, approval.companyId);
    return approval;
  }

  @Post('companies/:companyId/approvals')
  @UsePipes(new ZodValidationPipe(createApprovalSchema))
  async create(
    @Param('companyId') companyId: string,
    @Body() dto: CreateApprovalDto,
    @CurrentActor() actor: Actor,
    @Res() res: Response,
  ) {
    this.assertCompanyAccess(actor, companyId);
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
    this.assertCompanyAccess(actor, approval.companyId);
    return this.approvalsService.listIssuesForApproval(id);
  }

  @Post('approvals/:id/approve')
  @UseGuards(BoardMutationGuard)
  @UsePipes(new ZodValidationPipe(resolveApprovalSchema))
  async approve(
    @Param('id') id: string,
    @Body() dto: ResolveApprovalDto,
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
  @UsePipes(new ZodValidationPipe(resolveApprovalSchema))
  async reject(
    @Param('id') id: string,
    @Body() dto: ResolveApprovalDto,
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
  @UsePipes(new ZodValidationPipe(requestApprovalRevisionSchema))
  async requestRevision(
    @Param('id') id: string,
    @Body() dto: RequestApprovalRevisionDto,
  ) {
    return this.approvalsService.requestRevision(
      id,
      dto.decidedByUserId ?? 'board',
      dto.decisionNote,
    );
  }

  @Post('approvals/:id/resubmit')
  @UsePipes(new ZodValidationPipe(resubmitApprovalSchema))
  async resubmit(
    @Param('id') id: string,
    @Body() dto: ResubmitApprovalDto,
    @CurrentActor() actor: Actor,
  ) {
    // Company access check done inside service (needs to fetch approval first)
    const raw = await this.approvalsService.getRaw(id);
    if (!raw) {
      const { NotFoundException } = await import('@nestjs/common');
      throw new NotFoundException('Approval not found');
    }
    this.assertCompanyAccess(actor, raw.companyId);
    return this.approvalsService.resubmit(id, dto.payload, actor);
  }

  @Get('approvals/:id/comments')
  async listComments(
    @Param('id') id: string,
    @CurrentActor() actor: Actor,
  ) {
    const raw = await this.approvalsService.getRaw(id);
    if (!raw) {
      const { NotFoundException } = await import('@nestjs/common');
      throw new NotFoundException('Approval not found');
    }
    this.assertCompanyAccess(actor, raw.companyId);
    return this.approvalsService.listComments(id);
  }

  @Post('approvals/:id/comments')
  @UsePipes(new ZodValidationPipe(addApprovalCommentSchema))
  async addComment(
    @Param('id') id: string,
    @Body() dto: AddApprovalCommentDto,
    @CurrentActor() actor: Actor,
    @Res() res: Response,
  ) {
    const raw = await this.approvalsService.getRaw(id);
    if (!raw) {
      const { NotFoundException } = await import('@nestjs/common');
      throw new NotFoundException('Approval not found');
    }
    this.assertCompanyAccess(actor, raw.companyId);
    const comment = await this.approvalsService.addComment(id, dto.body, actor);
    res.status(201).json(comment);
  }
}
