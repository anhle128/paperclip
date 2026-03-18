import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import type { Response } from 'express';

import { BoardMutationGuard } from '../../common/guards/board-mutation.guard.js';
import { CompanyMemberGuard } from '../../common/guards/company-member.guard.js';
import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/index.js';
import type { Actor } from '../../common/types/actor.types.js';
import { IssuesService } from './issues.service.js';
import { createIssueSchema, type CreateIssueDto } from './dto/create-issue.dto.js';
import { updateIssueSchema, type UpdateIssueDto } from './dto/update-issue.dto.js';

@Controller()
export class IssuesController {
  constructor(@Inject(IssuesService) private readonly issuesService: IssuesService) {}

  @Get('companies/:companyId/issues')
  @UseGuards(CompanyMemberGuard)
  list(
    @Param('companyId') companyId: string,
    @Query('status') status?: string,
    @Query('assigneeAgentId') assigneeAgentId?: string,
    @Query('assigneeUserId') assigneeUserId?: string,
    @Query('projectId') projectId?: string,
    @Query('parentId') parentId?: string,
    @Query('labelId') labelId?: string,
    @Query('q') q?: string,
  ) {
    return this.issuesService.list(companyId, {
      status,
      assigneeAgentId,
      assigneeUserId,
      projectId,
      parentId,
      labelId,
      q,
    });
  }

  @Get('issues/:id')
  getById(
    @Param('id') id: string,
    @CurrentActor() actor: Actor,
  ) {
    return this.issuesService.getById(id, actor);
  }

  @Post('companies/:companyId/issues')
  @UseGuards(CompanyMemberGuard)
  @UsePipes(new ZodValidationPipe(createIssueSchema))
  async create(
    @Param('companyId') companyId: string,
    @Body() dto: CreateIssueDto,
    @CurrentActor() actor: Actor,
    @Res() res: Response,
  ) {
    const issue = await this.issuesService.create(companyId, dto, actor);
    res.status(201).json(issue);
  }

  @Patch('issues/:id')
  @UsePipes(new ZodValidationPipe(updateIssueSchema))
  update(
    @Param('id') id: string,
    @Body() dto: UpdateIssueDto,
    @CurrentActor() actor: Actor,
  ) {
    return this.issuesService.update(id, dto, actor);
  }

  @Delete('issues/:id')
  @UseGuards(BoardMutationGuard)
  remove(@Param('id') id: string) {
    return this.issuesService.remove(id);
  }
}
