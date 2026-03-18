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
import { AgentsService } from './agents.service.js';
import { createAgentSchema, type CreateAgentDto } from './dto/create-agent.dto.js';
import { updateAgentSchema, type UpdateAgentDto } from './dto/update-agent.dto.js';
import { createAgentHireSchema, type HireAgentDto } from './dto/hire-agent.dto.js';
import { testAdapterEnvironmentSchema, type TestAdapterEnvironmentDto } from './dto/test-adapter-environment.dto.js';

@Controller()
export class AgentsController {
  constructor(@Inject(AgentsService) private readonly agentsService: AgentsService) {}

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

  /** Hire agent — creates with optional approval flow based on company settings */
  @Post('companies/:companyId/agent-hires')
  @UseGuards(CompanyMemberGuard)
  @UsePipes(new ZodValidationPipe(createAgentHireSchema))
  async hire(
    @Param('companyId') companyId: string,
    @Body() dto: HireAgentDto,
    @CurrentActor() actor: Actor,
    @Res() res: Response,
  ) {
    const result = await this.agentsService.hire(companyId, dto, actor);
    res.status(201).json(result);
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

  /** Pause agent — board only, cancels active work */
  @Post('agents/:id/pause')
  @UseGuards(BoardMutationGuard)
  pause(@Param('id') id: string) {
    return this.agentsService.pause(id);
  }

  /** Resume paused agent back to idle — board only */
  @Post('agents/:id/resume')
  @UseGuards(BoardMutationGuard)
  resume(@Param('id') id: string) {
    return this.agentsService.resume(id);
  }

  /** Terminate agent and revoke API keys — board only */
  @Post('agents/:id/terminate')
  @UseGuards(BoardMutationGuard)
  terminate(@Param('id') id: string) {
    return this.agentsService.terminate(id);
  }

  /** List available models for an adapter type */
  @Get('companies/:companyId/adapters/:type/models')
  @UseGuards(CompanyMemberGuard)
  listAdapterModels(@Param('type') type: string) {
    return this.agentsService.listAdapterModels(type);
  }

  /** Test adapter environment — validates adapter config works */
  @Post('companies/:companyId/adapters/:type/test-environment')
  @UseGuards(CompanyMemberGuard)
  @UsePipes(new ZodValidationPipe(testAdapterEnvironmentSchema))
  testAdapterEnvironment(
    @Param('companyId') companyId: string,
    @Param('type') type: string,
    @Body() dto: TestAdapterEnvironmentDto,
  ) {
    return this.agentsService.testAdapterEnvironment(companyId, type, dto);
  }

  @Delete('agents/:id')
  @UseGuards(BoardMutationGuard)
  remove(@Param('id') id: string) {
    return this.agentsService.remove(id);
  }
}
