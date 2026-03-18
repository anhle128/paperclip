import {
  Inject,
  Injectable,
  NotFoundException,
  ForbiddenException,
  UnprocessableEntityException,
} from '@nestjs/common';

import type { Db } from '@paperclipai/db';
import { heartbeatService } from '@paperclipai/server/services/heartbeat';
import { agentService } from '@paperclipai/server/services/agents';
import { redactEventPayload } from '@paperclipai/server/redaction';
import { logActivity } from '@paperclipai/server/services/activity-log';

import { DATABASE } from '../../infrastructure/database/index.js';
import { AGENT_REPO, type IAgentRepository } from '../../core/ports/agent.repository.js';
import { SecretsService } from '../secrets/secrets.service.js';
import type { Actor } from '../../common/types/actor.types.js';
import {
  DEFAULT_INSTRUCTIONS_PATH_KEYS,
  asRecord,
  asNonEmptyString,
  resolveInstructionsFilePath,
} from './agents-runtime.helpers.js';

@Injectable()
export class AgentsRuntimeService {
  private readonly heartbeat: ReturnType<typeof heartbeatService>;
  private readonly agentSvc: ReturnType<typeof agentService>;
  private readonly strictSecretsMode = process.env.PAPERCLIP_SECRETS_STRICT_MODE === 'true';

  constructor(
    @Inject(DATABASE) private readonly db: Db,
    @Inject(AGENT_REPO) private readonly agentRepo: IAgentRepository,
    @Inject(SecretsService) private readonly secretsService: SecretsService,
  ) {
    this.heartbeat = heartbeatService(this.db);
    this.agentSvc = agentService(this.db);
  }

  /** GET /agents/:id/runtime-state */
  async getRuntimeState(id: string) {
    const agent = await this.agentRepo.findById(id);
    if (!agent) throw new NotFoundException('Agent not found');
    return this.heartbeat.getRuntimeState(id);
  }

  /** GET /agents/:id/task-sessions */
  async listTaskSessions(id: string) {
    const agent = await this.agentRepo.findById(id);
    if (!agent) throw new NotFoundException('Agent not found');
    const sessions = await this.heartbeat.listTaskSessions(id);
    return sessions.map((session: Record<string, unknown>) => ({
      ...session,
      sessionParamsJson: redactEventPayload((session.sessionParamsJson as Record<string, unknown>) ?? null),
    }));
  }

  /** POST /agents/:id/runtime-state/reset-session */
  async resetRuntimeSession(id: string, body: { taskKey?: string }, actor: Actor) {
    const agent = await this.agentRepo.findById(id);
    if (!agent) throw new NotFoundException('Agent not found');
    const taskKey =
      typeof body.taskKey === 'string' && body.taskKey.trim().length > 0
        ? body.taskKey.trim()
        : null;
    const state = await this.heartbeat.resetRuntimeSession(id, { taskKey });
    await logActivity(this.db, {
      companyId: agent.companyId,
      actorType: 'user',
      actorId: actor.userId ?? 'board',
      action: 'agent.runtime_session_reset',
      entityType: 'agent',
      entityId: id,
      details: { taskKey: taskKey ?? null },
    });
    return state;
  }

  /** PATCH /agents/:id/permissions */
  async updatePermissions(id: string, body: { canCreateAgents: boolean }, actor: Actor): Promise<Record<string, unknown>> {
    const existing = await this.agentRepo.findById(id);
    if (!existing) throw new NotFoundException('Agent not found');

    if (actor.type === 'agent') {
      const actorAgent = actor.agentId ? await this.agentRepo.findById(actor.agentId) : null;
      if (!actorAgent || actorAgent.companyId !== existing.companyId) {
        throw new ForbiddenException('Forbidden');
      }
      if (actorAgent.role !== 'ceo') {
        throw new ForbiddenException('Only CEO can manage permissions');
      }
    }

    const agent = await this.agentSvc.updatePermissions(id, body);
    if (!agent) throw new NotFoundException('Agent not found');

    const actorInfo = this.getActorInfo(actor);
    await logActivity(this.db, {
      companyId: agent.companyId,
      actorType: actorInfo.actorType,
      actorId: actorInfo.actorId,
      agentId: actorInfo.agentId,
      runId: actorInfo.runId,
      action: 'agent.permissions_updated',
      entityType: 'agent',
      entityId: agent.id,
      details: body,
    });
    return agent;
  }

  /** GET /agents/:id/keys */
  async listKeys(id: string) {
    return this.agentSvc.listKeys(id);
  }

  /** POST /agents/:id/keys */
  async createKey(id: string, name: string, actor: Actor) {
    const key = await this.agentSvc.createApiKey(id, name);

    const agent = await this.agentRepo.findById(id);
    if (agent) {
      await logActivity(this.db, {
        companyId: agent.companyId,
        actorType: 'user',
        actorId: actor.userId ?? 'board',
        action: 'agent.key_created',
        entityType: 'agent',
        entityId: agent.id,
        details: { keyId: key.id, name: key.name },
      });
    }

    return key;
  }

  /** DELETE /agents/:id/keys/:keyId */
  async revokeKey(keyId: string) {
    const revoked = await this.agentSvc.revokeKey(keyId);
    if (!revoked) throw new NotFoundException('Key not found');
    return { ok: true };
  }

  /** PATCH /agents/:id/instructions-path */
  async updateInstructionsPath(
    id: string,
    body: { path: string | null; adapterConfigKey?: string },
    actor: Actor,
  ) {
    const existing = await this.agentRepo.findById(id);
    if (!existing) throw new NotFoundException('Agent not found');

    await this.assertCanManageInstructionsPath(actor, existing);

    const existingAdapterConfig = asRecord(existing.adapterConfig) ?? {};
    const explicitKey = asNonEmptyString(body.adapterConfigKey);
    const defaultKey = DEFAULT_INSTRUCTIONS_PATH_KEYS[existing.adapterType] ?? null;
    const adapterConfigKey = explicitKey ?? defaultKey;
    if (!adapterConfigKey) {
      throw new UnprocessableEntityException(
        `No default instructions path key for adapter type '${existing.adapterType}'. Provide adapterConfigKey.`,
      );
    }

    const nextAdapterConfig: Record<string, unknown> = { ...existingAdapterConfig };
    if (body.path === null) {
      delete nextAdapterConfig[adapterConfigKey];
    } else {
      nextAdapterConfig[adapterConfigKey] = resolveInstructionsFilePath(body.path, existingAdapterConfig);
    }

    const normalizedAdapterConfig = await this.secretsService.normalizeAdapterConfigForPersistence(
      existing.companyId,
      nextAdapterConfig,
      { strictMode: this.strictSecretsMode },
    );
    const actorInfo = this.getActorInfo(actor);
    const agent = await this.agentRepo.update(
      id,
      { adapterConfig: normalizedAdapterConfig } as any,
      {
        recordRevision: {
          createdByAgentId: actorInfo.agentId,
          createdByUserId: actorInfo.actorType === 'user' ? actorInfo.actorId : null,
          source: 'instructions_path_patch',
        },
      },
    );
    if (!agent) throw new NotFoundException('Agent not found');

    const updatedAdapterConfig = asRecord(agent.adapterConfig) ?? {};
    const pathValue = asNonEmptyString(updatedAdapterConfig[adapterConfigKey]);

    await logActivity(this.db, {
      companyId: agent.companyId,
      actorType: actorInfo.actorType,
      actorId: actorInfo.actorId,
      agentId: actorInfo.agentId,
      runId: actorInfo.runId,
      action: 'agent.instructions_path_updated',
      entityType: 'agent',
      entityId: agent.id,
      details: { adapterConfigKey, path: pathValue, cleared: body.path === null },
    });

    return { agentId: agent.id, adapterType: agent.adapterType, adapterConfigKey, path: pathValue };
  }

  /** Extract actor info for activity logging — mirrors old server getActorInfo */
  private getActorInfo(actor: Actor) {
    return {
      actorType: actor.type === 'agent' ? ('agent' as const) : ('user' as const),
      actorId: actor.type === 'agent' ? (actor.agentId ?? 'unknown') : (actor.userId ?? 'board'),
      agentId: actor.agentId ?? null,
      runId: actor.runId ?? null,
    };
  }

  /** Check if actor can manage instructions path for target agent */
  private async assertCanManageInstructionsPath(
    actor: Actor,
    targetAgent: { id: string; companyId: string },
  ) {
    if (actor.type === 'board') return;
    if (!actor.agentId) throw new ForbiddenException('Agent authentication required');

    const actorAgent = await this.agentRepo.findById(actor.agentId);
    if (!actorAgent || actorAgent.companyId !== targetAgent.companyId) {
      throw new ForbiddenException('Agent key cannot access another company');
    }
    if (actorAgent.id === targetAgent.id) return;

    const chainOfCommand = await this.agentRepo.getChainOfCommand(targetAgent.id);
    if (chainOfCommand.some((manager) => manager.id === actorAgent.id)) return;

    throw new ForbiddenException('Only the target agent or an ancestor manager can update instructions path');
  }
}
