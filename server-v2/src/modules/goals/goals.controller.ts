import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';

import { BoardMutationGuard } from '../../common/guards/board-mutation.guard.js';
import { ZodValidationPipe } from '../../common/pipes/index.js';
import { GoalsService } from './goals.service.js';
import { createGoalSchema, type CreateGoalDto } from './dto/create-goal.dto.js';
import { updateGoalSchema, type UpdateGoalDto } from './dto/update-goal.dto.js';

@Controller()
export class GoalsController {
  constructor(@Inject(GoalsService) private readonly goalsService: GoalsService) {}

  @Get('companies/:companyId/goals')
  list(@Param('companyId') companyId: string) {
    return this.goalsService.list(companyId);
  }

  @Get('goals/:id')
  getById(@Param('id') id: string) {
    return this.goalsService.getById(id);
  }

  @Post('companies/:companyId/goals')
  @UseGuards(BoardMutationGuard)
  create(
    @Param('companyId') companyId: string,
    @Body(new ZodValidationPipe(createGoalSchema)) dto: CreateGoalDto,
  ) {
    return this.goalsService.create(companyId, dto);
  }

  @Patch('goals/:id')
  @UseGuards(BoardMutationGuard)
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateGoalSchema)) dto: UpdateGoalDto,
  ) {
    return this.goalsService.update(id, dto);
  }

  @Delete('goals/:id')
  @UseGuards(BoardMutationGuard)
  remove(@Param('id') id: string) {
    return this.goalsService.remove(id);
  }
}
