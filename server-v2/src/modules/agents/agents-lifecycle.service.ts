import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import type { Db } from '@paperclipai/db';
import { heartbeatService } from '@paperclipai/server/services/heartbeat';
import { logActivity } from '@paperclipai/server/services/activity-log';
import { runClaudeLogin } from '@paperclipai/adapter-claude-local/server';

import { DATABASE } from '../../infrastructure/database/index.js';
import { AGENT_REPO, type IAgentRepository } from '../../core/ports/agent.repository.js';
import { SecretsService } from '../secrets/secrets.service.js';
import type { WakeAgent } from '@paperclipai/shared';

import type { Actor } from '../../common/types/actor.types.js';
import { asRecord } from './agents-runtime.helpers.js';

@Injectable()
export class AgentsLifecycleService {
  private readonly heartbeat: ReturnType<typeof heartbeatService>;

  constructor(
    @Inject(DATABASE) private readonly db: Db,
    @Inject(AGENT_REPO) private readonly agentRepo: IAgentRepository,
    @Inject(SecretsService) private readonly secretsService: SecretsService,
  ) {
    this.heartbeat = heartbeatService(this.db);
  }

  /** POST /agents/:id/wakeup */
  async wakeup(id: string, body: WakeAgent, actor: Actor) {
    const agent = await this.agentRepo.findById(id);
    if (!agent) throw new NotFoundException('Agent not found');

    if (actor.type === 'agent' && actor.agentId !== id) {
      throw new ForbiddenException('Agent can only invoke itself');
    }

    const run = await this.heartbeat.wakeup(id, {
      source: body.source,
      triggerDetail: body.triggerDetail ?? 'manual',
      reason: body.reason ?? null,
      payload: body.payload ?? null,
      idempotencyKey: body.idempotencyKey ?? null,
      requestedByActorType: actor.type === 'agent' ? 'agent' : 'user',
      requestedByActorId: actor.type === 'agent' ? (actor.agentId ?? null) : (actor.userId ?? null),
      contextSnapshot: {
        triggeredBy: actor.type,
        actorId: actor.type === 'agent' ? actor.agentId : actor.userId,
        forceFreshSession: body.forceFreshSession === true,
      },
    });

    if (!run) return { status: 'skipped' };

    const actorInfo = this.getActorInfo(actor);
    await logActivity(this.db, {
      companyId: agent.companyId,
      actorType: actorInfo.actorType,
      actorId: actorInfo.actorId,
      agentId: actorInfo.agentId,
      runId: actorInfo.runId,
      action: 'heartbeat.invoked',
      entityType: 'heartbeat_run',
      entityId: run.id,
      details: { agentId: id },
    });

    return run;
  }

  /** POST /agents/:id/heartbeat/invoke */
  async invokeHeartbeat(id: string, actor: Actor) {
    const agent = await this.agentRepo.findById(id);
    if (!agent) throw new NotFoundException('Agent not found');

    if (actor.type === 'agent' && actor.agentId !== id) {
      throw new ForbiddenException('Agent can only invoke itself');
    }

    const run = await this.heartbeat.invoke(
      id,
      'on_demand',
      {
        triggeredBy: actor.type,
        actorId: actor.type === 'agent' ? actor.agentId : actor.userId,
      },
      'manual',
      {
        actorType: actor.type === 'agent' ? 'agent' : 'user',
        actorId: actor.type === 'agent' ? (actor.agentId ?? null) : (actor.userId ?? null),
      },
    );

    if (!run) return { status: 'skipped' };

    const actorInfo = this.getActorInfo(actor);
    await logActivity(this.db, {
      companyId: agent.companyId,
      actorType: actorInfo.actorType,
      actorId: actorInfo.actorId,
      agentId: actorInfo.agentId,
      runId: actorInfo.runId,
      action: 'heartbeat.invoked',
      entityType: 'heartbeat_run',
      entityId: run.id,
      details: { agentId: id },
    });

    return run;
  }

  /** POST /agents/:id/claude-login */
  async claudeLogin(id: string) {
    const agent = await this.agentRepo.findById(id);
    if (!agent) throw new NotFoundException('Agent not found');

    if (agent.adapterType !== 'claude_local') {
      throw new BadRequestException('Login is only supported for claude_local agents');
    }

    const config = asRecord(agent.adapterConfig) ?? {};
    const { config: runtimeConfig } = await this.secretsService.resolveAdapterConfigForRuntime(
      agent.companyId,
      config,
    );

    return runClaudeLogin({
      runId: `claude-login-${randomUUID()}`,
      agent: {
        id: agent.id,
        companyId: agent.companyId,
        name: agent.name,
        adapterType: agent.adapterType,
        adapterConfig: agent.adapterConfig,
      },
      config: runtimeConfig,
    });
  }

  /** Extract actor info for activity logging */
  private getActorInfo(actor: Actor) {
    return {
      actorType: actor.type === 'agent' ? ('agent' as const) : ('user' as const),
      actorId: actor.type === 'agent' ? (actor.agentId ?? 'unknown') : (actor.userId ?? 'board'),
      agentId: actor.agentId ?? null,
      runId: actor.runId ?? null,
    };
  }
}
