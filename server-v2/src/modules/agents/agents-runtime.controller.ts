import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';

import {
  createAgentKeySchema,
  resetAgentSessionSchema,
  updateAgentPermissionsSchema,
  updateAgentInstructionsPathSchema,
  wakeAgentSchema,
  type WakeAgent,
} from '@paperclipai/shared';

import { BoardMutationGuard } from '../../common/guards/board-mutation.guard.js';

import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/index.js';
import type { Actor } from '../../common/types/actor.types.js';
import { AgentsRuntimeService } from './agents-runtime.service.js';
import { AgentsLifecycleService } from './agents-lifecycle.service.js';

@Controller()
export class AgentsRuntimeController {
  constructor(
    @Inject(AgentsRuntimeService) private readonly runtimeService: AgentsRuntimeService,
    @Inject(AgentsLifecycleService) private readonly lifecycleService: AgentsLifecycleService,
  ) {}

  /** GET /agents/:id/runtime-state */
  @Get('agents/:id/runtime-state')
  getRuntimeState(@Param('id') id: string) {
    return this.runtimeService.getRuntimeState(id);
  }

  /** GET /agents/:id/task-sessions */
  @Get('agents/:id/task-sessions')
  listTaskSessions(@Param('id') id: string) {
    return this.runtimeService.listTaskSessions(id);
  }

  /** POST /agents/:id/runtime-state/reset-session */
  @Post('agents/:id/runtime-state/reset-session')
  resetSession(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(resetAgentSessionSchema)) body: { taskKey?: string },
    @CurrentActor() actor: Actor,
  ) {
    return this.runtimeService.resetRuntimeSession(id, body, actor);
  }

  /** PATCH /agents/:id/permissions */
  @Patch('agents/:id/permissions')
  updatePermissions(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateAgentPermissionsSchema)) body: { canCreateAgents: boolean },
    @CurrentActor() actor: Actor,
  ): Promise<Record<string, unknown>> {
    return this.runtimeService.updatePermissions(id, body, actor);
  }

  /** GET /agents/:id/keys */
  @Get('agents/:id/keys')
  @UseGuards(BoardMutationGuard)
  listKeys(@Param('id') id: string) {
    return this.runtimeService.listKeys(id);
  }

  /** POST /agents/:id/keys */
  @Post('agents/:id/keys')
  @HttpCode(201)
  @UseGuards(BoardMutationGuard)
  createKey(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createAgentKeySchema)) body: { name: string },
    @CurrentActor() actor: Actor,
  ) {
    return this.runtimeService.createKey(id, body.name, actor);
  }

  /** DELETE /agents/:id/keys/:keyId */
  @Delete('agents/:id/keys/:keyId')
  @UseGuards(BoardMutationGuard)
  revokeKey(@Param('keyId') keyId: string) {
    return this.runtimeService.revokeKey(keyId);
  }

  /** POST /agents/:id/wakeup */
  @Post('agents/:id/wakeup')
  @HttpCode(202)
  wakeup(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(wakeAgentSchema)) body: WakeAgent,
    @CurrentActor() actor: Actor,
  ) {
    return this.lifecycleService.wakeup(id, body, actor);
  }

  /** POST /agents/:id/heartbeat/invoke */
  @Post('agents/:id/heartbeat/invoke')
  @HttpCode(202)
  invokeHeartbeat(
    @Param('id') id: string,
    @CurrentActor() actor: Actor,
  ) {
    return this.lifecycleService.invokeHeartbeat(id, actor);
  }

  /** POST /agents/:id/claude-login */
  @Post('agents/:id/claude-login')
  @UseGuards(BoardMutationGuard)
  claudeLogin(@Param('id') id: string) {
    return this.lifecycleService.claudeLogin(id);
  }

  /** PATCH /agents/:id/instructions-path */
  @Patch('agents/:id/instructions-path')
  updateInstructionsPath(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateAgentInstructionsPathSchema)) body: { path: string | null; adapterConfigKey?: string },
    @CurrentActor() actor: Actor,
  ) {
    return this.runtimeService.updateInstructionsPath(id, body, actor);
  }
}
