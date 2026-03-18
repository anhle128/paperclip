import {
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
  UsePipes,
} from '@nestjs/common';
import type { Response } from 'express';

import { CompanyMemberGuard } from '../../common/guards/company-member.guard.js';
import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/index.js';
import type { Actor } from '../../common/types/actor.types.js';
import { IssuesService } from './issues.service.js';
import { IssuesCommentsService } from './issues-comments.service.js';
import { addIssueCommentSchema, type AddIssueCommentDto } from './dto/add-issue-comment.dto.js';

@Controller()
export class IssuesCommentsController {
  constructor(
    @Inject(IssuesCommentsService) private readonly commentsService: IssuesCommentsService,
    @Inject(IssuesService) private readonly issuesService: IssuesService,
  ) {}

  /** GET /issues/:id/comments — list comments with cursor pagination */
  @Get('issues/:id/comments')
  async listComments(
    @Param('id') id: string,
    @Query('after') after: string | undefined,
    @Query('afterCommentId') afterCommentId: string | undefined,
    @Query('order') order: string | undefined,
    @Query('limit') limitStr: string | undefined,
    @CurrentActor() actor: Actor,
  ) {
    const issue = await this.issuesService.getById(id, actor);
    CompanyMemberGuard.assertCompanyAccess(actor, issue.companyId);

    const afterId =
      after?.trim() || afterCommentId?.trim() || null;
    const sortOrder = order?.trim().toLowerCase() === 'asc' ? 'asc' : 'desc';
    const limitRaw = limitStr?.trim() ? Number(limitStr) : null;
    const limit = limitRaw && Number.isFinite(limitRaw) && limitRaw > 0
      ? Math.min(Math.floor(limitRaw), 500)
      : null;

    return this.commentsService.listComments(id, {
      afterCommentId: afterId,
      order: sortOrder,
      limit,
    });
  }

  /** GET /issues/:id/comments/:commentId — get single comment */
  @Get('issues/:id/comments/:commentId')
  async getComment(
    @Param('id') id: string,
    @Param('commentId') commentId: string,
    @CurrentActor() actor: Actor,
  ) {
    const issue = await this.issuesService.getById(id, actor);
    CompanyMemberGuard.assertCompanyAccess(actor, issue.companyId);

    const comment = await this.commentsService.getComment(commentId);
    if (!comment || comment.issueId !== id) {
      throw new NotFoundException('Comment not found');
    }
    return comment;
  }

  /** POST /issues/:id/comments — add comment with optional reopen/interrupt */
  @Post('issues/:id/comments')
  @UsePipes(new ZodValidationPipe(addIssueCommentSchema))
  async addComment(
    @Param('id') id: string,
    @Body() dto: AddIssueCommentDto,
    @CurrentActor() actor: Actor,
    @Res() res: Response,
  ) {
    const issue = await this.issuesService.getById(id, actor);
    CompanyMemberGuard.assertCompanyAccess(actor, issue.companyId);

    const comment = await this.commentsService.addComment(id, dto, actor, {
      id: issue.id,
      companyId: issue.companyId,
      status: issue.status,
      assigneeAgentId: issue.assigneeAgentId,
      identifier: issue.identifier,
      title: issue.title,
      executionRunId: issue.executionRunId,
    });
    res.status(201).json(comment);
  }
}
