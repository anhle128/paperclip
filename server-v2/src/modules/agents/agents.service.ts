import {
  Inject,
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { AGENT_REPO, type IAgentRepository, type AgentWithUrlKey } from '../../core/ports/agent.repository.js';
import { COMPANY_REPO, type ICompanyRepository } from '../../core/ports/company.repository.js';
import { ApprovalsService } from '../approvals/approvals.service.js';
import { SecretsService } from '../secrets/secrets.service.js';
import { redactEventPayload } from '@paperclipai/server/redaction';
import { findServerAdapter, listAdapterModels } from '@paperclipai/server/adapters';
import type { Actor } from '../../common/types/actor.types.js';
import type { CreateAgentDto } from './dto/create-agent.dto.js';
import type { UpdateAgentDto } from './dto/update-agent.dto.js';
import type { HireAgentDto } from './dto/hire-agent.dto.js';
import type { TestAdapterEnvironmentDto } from './dto/test-adapter-environment.dto.js';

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

/** Parse sourceIssueId/sourceIssueIds into deduplicated array */
function parseSourceIssueIds(dto: HireAgentDto): string[] {
  const ids: string[] = [];
  if (dto.sourceIssueId) ids.push(dto.sourceIssueId);
  if (dto.sourceIssueIds) ids.push(...dto.sourceIssueIds);
  return Array.from(new Set(ids.filter((id): id is string => typeof id === 'string' && id.length > 0)));
}

@Injectable()
export class AgentsService {
  private readonly strictSecretsMode = process.env.PAPERCLIP_SECRETS_STRICT_MODE === 'true';

  constructor(
    @Inject(AGENT_REPO) private readonly agentRepo: IAgentRepository,
    @Inject(COMPANY_REPO) private readonly companyRepo: ICompanyRepository,
    @Inject(ApprovalsService) private readonly approvalsService: ApprovalsService,
    @Inject(SecretsService) private readonly secretsService: SecretsService,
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

  /** Hire an agent — creates with pending_approval status if company requires board approval */
  async hire(
    companyId: string,
    dto: HireAgentDto,
    actor: Actor,
  ): Promise<{ agent: AgentWithUrlKey; approval: Record<string, unknown> | null }> {
    const company = await this.companyRepo.findById(companyId);
    if (!company) throw new NotFoundException('Company not found');

    const sourceIssueIds = parseSourceIssueIds(dto);
    const { sourceIssueId: _sid, sourceIssueIds: _sids, ...hireInput } = dto;

    const requiresApproval = company.requireBoardApprovalForNewAgents;
    const status = requiresApproval ? 'pending_approval' : 'idle';

    const agent = await this.agentRepo.create(companyId, {
      ...hireInput,
      adapterConfig: (hireInput.adapterConfig ?? {}) as Record<string, unknown>,
      runtimeConfig: (hireInput.runtimeConfig ?? {}) as Record<string, unknown>,
      status,
      spentMonthlyCents: 0,
      lastHeartbeatAt: null,
    });

    let approval: Record<string, unknown> | null = null;

    if (requiresApproval) {
      const requestedAdapterType = hireInput.adapterType ?? agent.adapterType;
      const requestedAdapterConfig = redactEventPayload(
        (hireInput.adapterConfig ?? agent.adapterConfig) as Record<string, unknown>,
      ) ?? {};
      const requestedRuntimeConfig = redactEventPayload(
        (hireInput.runtimeConfig ?? agent.runtimeConfig) as Record<string, unknown>,
      ) ?? {};
      const requestedMetadata = redactEventPayload(
        ((hireInput.metadata ?? agent.metadata ?? {}) as Record<string, unknown>),
      ) ?? {};

      const approvalResult = await this.approvalsService.create(
        companyId,
        {
          type: 'hire_agent',
          payload: {
            name: hireInput.name,
            role: hireInput.role,
            title: hireInput.title ?? null,
            icon: hireInput.icon ?? null,
            reportsTo: hireInput.reportsTo ?? null,
            capabilities: hireInput.capabilities ?? null,
            adapterType: requestedAdapterType,
            adapterConfig: requestedAdapterConfig,
            runtimeConfig: requestedRuntimeConfig,
            budgetMonthlyCents: typeof hireInput.budgetMonthlyCents === 'number'
              ? hireInput.budgetMonthlyCents
              : agent.budgetMonthlyCents,
            metadata: requestedMetadata,
            agentId: agent.id,
            requestedByAgentId: actor.type === 'agent' ? (actor.agentId ?? null) : null,
            requestedConfigurationSnapshot: {
              adapterType: requestedAdapterType,
              adapterConfig: requestedAdapterConfig,
              runtimeConfig: requestedRuntimeConfig,
            },
          },
          requestedByAgentId: actor.type === 'agent' ? (actor.agentId ?? null) : null,
          requestedByUserId: actor.type === 'board' ? (actor.userId ?? null) : null,
        },
        actor,
        sourceIssueIds,
      );
      approval = approvalResult as unknown as Record<string, unknown>;
    }

    return { agent, approval };
  }

  /** Pause agent — board only */
  async pause(id: string): Promise<AgentWithUrlKey> {
    try {
      const agent = await this.agentRepo.pause(id);
      if (!agent) throw new NotFoundException('Agent not found');
      return agent;
    } catch (err) {
      if (err instanceof Error && err.message.includes('Cannot pause')) {
        throw new ConflictException(err.message);
      }
      throw err;
    }
  }

  /** Resume agent — board only */
  async resume(id: string): Promise<AgentWithUrlKey> {
    try {
      const agent = await this.agentRepo.resume(id);
      if (!agent) throw new NotFoundException('Agent not found');
      return agent;
    } catch (err) {
      if (err instanceof Error && (err.message.includes('Cannot resume') || err.message.includes('cannot be resumed'))) {
        throw new ConflictException(err.message);
      }
      throw err;
    }
  }

  /** Terminate agent and revoke API keys — board only */
  async terminate(id: string): Promise<AgentWithUrlKey> {
    const agent = await this.agentRepo.terminate(id);
    if (!agent) throw new NotFoundException('Agent not found');
    // Heartbeat cancellation deferred to US-031 (heartbeat service)
    return agent;
  }

  /** Activate agent after hire approval — called by approval workflow */
  async activatePendingApproval(id: string): Promise<AgentWithUrlKey | null> {
    return this.agentRepo.activatePendingApproval(id);
  }

  /** List adapter models for a given adapter type */
  async listAdapterModels(type: string): Promise<{ id: string; label: string }[]> {
    return listAdapterModels(type);
  }

  /** Test adapter environment — normalizes config via secrets, invokes adapter testEnvironment() */
  async testAdapterEnvironment(
    companyId: string,
    adapterType: string,
    dto: TestAdapterEnvironmentDto,
  ) {
    const adapter = findServerAdapter(adapterType);
    if (!adapter) {
      throw new NotFoundException(`Unknown adapter type: ${adapterType}`);
    }

    const inputAdapterConfig = (dto.adapterConfig ?? {}) as Record<string, unknown>;
    const normalizedAdapterConfig = await this.secretsService.normalizeAdapterConfigForPersistence(
      companyId,
      inputAdapterConfig,
      { strictMode: this.strictSecretsMode },
    );
    const { config: runtimeAdapterConfig } = await this.secretsService.resolveAdapterConfigForRuntime(
      companyId,
      normalizedAdapterConfig,
    );

    return adapter.testEnvironment({
      companyId,
      adapterType,
      config: runtimeAdapterConfig,
    });
  }
}
