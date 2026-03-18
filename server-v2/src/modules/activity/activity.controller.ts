import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  UseGuards,
  UsePipes,
} from '@nestjs/common';

import { BoardMutationGuard } from '../../common/guards/board-mutation.guard.js';
import { ZodValidationPipe } from '../../common/pipes/index.js';
import { ActivityService } from './activity.service.js';
import { createActivitySchema, type CreateActivityDto } from './dto/index.js';

@Controller()
export class ActivityController {
  constructor(@Inject(ActivityService) private readonly activityService: ActivityService) {}

  @Get('companies/:companyId/activity')
  list(
    @Param('companyId') companyId: string,
    @Query('agentId') agentId?: string,
    @Query('entityType') entityType?: string,
    @Query('entityId') entityId?: string,
  ) {
    return this.activityService.list({
      companyId,
      agentId,
      entityType,
      entityId,
    });
  }

  @Post('companies/:companyId/activity')
  @UseGuards(BoardMutationGuard)
  @UsePipes(new ZodValidationPipe(createActivitySchema))
  create(
    @Param('companyId') companyId: string,
    @Body() dto: CreateActivityDto,
  ) {
    return this.activityService.create(companyId, dto);
  }

  @Get('issues/:id/activity')
  async forIssue(@Param('id') id: string) {
    const { activity } = await this.activityService.forIssue(id);
    return activity;
  }

  @Get('issues/:id/runs')
  async runsForIssue(@Param('id') id: string) {
    const { runs } = await this.activityService.runsForIssue(id);
    return runs;
  }

  @Get('heartbeat-runs/:runId/issues')
  issuesForRun(@Param('runId') runId: string) {
    return this.activityService.issuesForRun(runId);
  }
}
