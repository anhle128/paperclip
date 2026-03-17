import {
  Body,
  Controller,
  Delete,
  Get,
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
import { AgentsService } from './agents.service.js';
import { createAgentSchema, type CreateAgentDto } from './dto/create-agent.dto.js';
import { updateAgentSchema, type UpdateAgentDto } from './dto/update-agent.dto.js';

@Controller()
export class AgentsController {
  constructor(private readonly agentsService: AgentsService) {}

  @Get('companies/:companyId/agents')
  @UseGuards(CompanyMemberGuard)
  list(
    @Param('companyId') companyId: string,
    @CurrentActor() actor: Actor,
  ) {
    return this.agentsService.list(companyId, actor);
  }

  @Get('agents/:id')
  getById(
    @Param('id') id: string,
    @Query('companyId') companyIdQuery: string | undefined,
    @CurrentActor() actor: Actor,
  ) {
    return this.agentsService.getById(id, actor, companyIdQuery);
  }

  @Post('companies/:companyId/agents')
  @UseGuards(CompanyMemberGuard)
  @UsePipes(new ZodValidationPipe(createAgentSchema))
  async create(
    @Param('companyId') companyId: string,
    @Body() dto: CreateAgentDto,
    @CurrentActor() actor: Actor,
    @Res() res: Response,
  ) {
    const agent = await this.agentsService.create(companyId, dto, actor);
    res.status(201).json(agent);
  }

  @Patch('agents/:id')
  @UsePipes(new ZodValidationPipe(updateAgentSchema))
  update(
    @Param('id') id: string,
    @Body() dto: UpdateAgentDto,
    @CurrentActor() actor: Actor,
  ) {
    return this.agentsService.update(id, dto, actor);
  }

  @Delete('agents/:id')
  @UseGuards(BoardMutationGuard)
  remove(@Param('id') id: string) {
    return this.agentsService.remove(id);
  }
}
