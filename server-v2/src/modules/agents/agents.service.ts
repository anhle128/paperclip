import {
  Inject,
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { AGENT_REPO, type IAgentRepository, type AgentWithUrlKey } from '../../core/ports/agent.repository.js';
import type { Actor } from '../../common/types/actor.types.js';
import type { CreateAgentDto } from './dto/create-agent.dto.js';
import type { UpdateAgentDto } from './dto/update-agent.dto.js';

/** Redact adapter/runtime config for agents that lack read permissions */
function redactForRestrictedView(agent: AgentWithUrlKey): AgentWithUrlKey {
  return { ...agent, adapterConfig: {}, runtimeConfig: {} };
}

/** Check if actor agent has canCreateAgents permission */
function canCreateAgents(agent: { permissions: Record<string, unknown> | null | undefined }): boolean {
  if (!agent.permissions || typeof agent.permissions !== 'object') return false;
  return Boolean((agent.permissions as Record<string, unknown>).canCreateAgents);
}

/** Summarize changed fields for activity log */
function summarizeUpdateDetails(patch: Record<string, unknown>): Record<string, unknown> {
  const changedTopLevelKeys = Object.keys(patch).sort();
  const details: Record<string, unknown> = { changedTopLevelKeys };
  const adapterConfig = patch.adapterConfig;
  if (adapterConfig && typeof adapterConfig === 'object' && !Array.isArray(adapterConfig)) {
    details.changedAdapterConfigKeys = Object.keys(adapterConfig as Record<string, unknown>).sort();
  }
  const runtimeConfig = patch.runtimeConfig;
  if (runtimeConfig && typeof runtimeConfig === 'object' && !Array.isArray(runtimeConfig)) {
    details.changedRuntimeConfigKeys = Object.keys(runtimeConfig as Record<string, unknown>).sort();
  }
  return details;
}

@Injectable()
export class AgentsService {
  constructor(
    @Inject(AGENT_REPO) private readonly agentRepo: IAgentRepository,
  ) {}

  /** Check if actor can read agent configurations for a company */
  async actorCanReadConfigs(actor: Actor, companyId: string): Promise<boolean> {
    if (actor.type === 'board') {
      return actor.source === 'local_implicit' || actor.isInstanceAdmin || true;
    }
    if (!actor.agentId) return false;
    const actorAgent = await this.agentRepo.findById(actor.agentId);
    if (!actorAgent || actorAgent.companyId !== companyId) return false;
    return canCreateAgents(actorAgent);
  }

  async list(companyId: string, actor: Actor): Promise<AgentWithUrlKey[]> {
    const result = await this.agentRepo.findByCompany(companyId);
    // Board actors always see full config
    if (actor.type === 'board') return result;
    const canRead = await this.actorCanReadConfigs(actor, companyId);
    if (canRead) return result;
    return result.map(redactForRestrictedView);
  }

  async getById(id: string, actor: Actor, companyIdQuery?: string): Promise<AgentWithUrlKey & { chainOfCommand: { id: string; name: string; role: string; title: string | null }[] }> {
    // Support shortname resolution when not UUID
    let agent: AgentWithUrlKey | null = null;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

    if (isUuid) {
      agent = await this.agentRepo.findById(id);
    } else {
      // Shortname resolution requires companyId
      const resolveCompanyId = companyIdQuery ?? (actor.type === 'agent' ? actor.companyId : null);
      if (!resolveCompanyId) {
        throw new UnprocessableEntityException('Agent shortname lookup requires companyId query parameter');
      }
      const resolved = await this.agentRepo.resolveByReference(resolveCompanyId, id);
      if (resolved.ambiguous) {
        throw new ConflictException('Agent shortname is ambiguous in this company. Use the agent ID.');
      }
      agent = resolved.agent;
    }

    if (!agent) throw new NotFoundException('Agent not found');

    const chainOfCommand = await this.agentRepo.getChainOfCommand(agent.id);

    // Redact for restricted agent views
    if (actor.type === 'agent' && actor.agentId !== agent.id) {
      const canRead = await this.actorCanReadConfigs(actor, agent.companyId);
      if (!canRead) {
        return { ...redactForRestrictedView(agent), chainOfCommand };
      }
    }

    return { ...agent, chainOfCommand };
  }

  async create(companyId: string, dto: CreateAgentDto, actor: Actor): Promise<AgentWithUrlKey> {
    // Agent actors can only create via board endpoints
    if (actor.type === 'agent') {
      throw new ForbiddenException('Agent actors must use board endpoints to create agents');
    }

    const agent = await this.agentRepo.create(companyId, {
      ...dto,
      adapterConfig: (dto.adapterConfig ?? {}) as Record<string, unknown>,
      runtimeConfig: (dto.runtimeConfig ?? {}) as Record<string, unknown>,
      status: 'idle',
      spentMonthlyCents: 0,
      lastHeartbeatAt: null,
    });

    return agent;
  }

  async update(id: string, dto: UpdateAgentDto, actor: Actor): Promise<AgentWithUrlKey> {
    const existing = await this.agentRepo.findById(id);
    if (!existing) throw new NotFoundException('Agent not found');

    // Permission check: board can always update, agent needs specific permissions
    if (actor.type === 'agent') {
      if (!actor.agentId) throw new ForbiddenException('Agent authentication required');
      const actorAgent = await this.agentRepo.findById(actor.agentId);
      if (!actorAgent || actorAgent.companyId !== existing.companyId) {
        throw new ForbiddenException('Agent key cannot access another company');
      }
      // Allow self-update, CEO, or agents with create permission
      if (actorAgent.id !== existing.id && actorAgent.role !== 'ceo' && !canCreateAgents(actorAgent)) {
        throw new ForbiddenException('Only CEO or agent creators can modify other agents');
      }
    }

    // Reject permissions field in update — use separate endpoint
    if (dto && typeof dto === 'object' && 'permissions' in dto && dto.permissions !== undefined) {
      throw new UnprocessableEntityException('Use /api/agents/:id/permissions for permission changes');
    }

    try {
      const agent = await this.agentRepo.update(id, dto as Partial<Record<string, unknown>> as any, {
        recordRevision: {
          createdByAgentId: actor.type === 'agent' ? actor.agentId : null,
          createdByUserId: actor.type === 'board' ? (actor.userId ?? null) : null,
          source: 'patch',
        },
      });
      if (!agent) throw new NotFoundException('Agent not found');
      return agent;
    } catch (err) {
      if (err instanceof Error) {
        if (err.message.includes('cannot be resumed') || err.message.includes('cannot be activated')) {
          throw new ConflictException(err.message);
        }
        if (err.message.includes('cycle') || err.message.includes('report to itself') || err.message.includes('Manager')) {
          throw new UnprocessableEntityException(err.message);
        }
        if (err.message.includes('shortname')) {
          throw new ConflictException(err.message);
        }
      }
      throw err;
    }
  }

  async remove(id: string): Promise<{ ok: true }> {
    const agent = await this.agentRepo.remove(id);
    if (!agent) throw new NotFoundException('Agent not found');
    return { ok: true };
  }
}
