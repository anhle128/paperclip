import {
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import { AGENT_REPO, type IAgentRepository, type AgentWithUrlKey } from '../../core/ports/agent.repository.js';
import { IssuesService } from '../issues/issues.service.js';
import { redactEventPayload } from '@paperclipai/server/redaction';
import type { Actor } from '../../common/types/actor.types.js';

/** Project fields for agent-configuration view */
function redactAgentConfiguration(agent: AgentWithUrlKey) {
  return {
    id: agent.id,
    companyId: agent.companyId,
    name: agent.name,
    role: agent.role,
    title: agent.title,
    status: agent.status,
    reportsTo: agent.reportsTo,
    adapterType: agent.adapterType,
    adapterConfig: redactEventPayload(agent.adapterConfig as Record<string, unknown>),
    runtimeConfig: redactEventPayload(agent.runtimeConfig as Record<string, unknown>),
    permissions: agent.permissions,
    updatedAt: agent.updatedAt,
  };
}

/** Redact secret values inside revision before/after snapshots */
function redactRevisionSnapshot(snapshot: unknown): Record<string, unknown> {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return {};
  const record = snapshot as Record<string, unknown>;
  return {
    ...record,
    adapterConfig: redactEventPayload(
      typeof record.adapterConfig === 'object' && record.adapterConfig !== null
        ? (record.adapterConfig as Record<string, unknown>)
        : {},
    ),
    runtimeConfig: redactEventPayload(
      typeof record.runtimeConfig === 'object' && record.runtimeConfig !== null
        ? (record.runtimeConfig as Record<string, unknown>)
        : {},
    ),
    metadata:
      typeof record.metadata === 'object' && record.metadata !== null
        ? redactEventPayload(record.metadata as Record<string, unknown>)
        : record.metadata ?? null,
  };
}

/** Redact before/after config in a revision row */
function redactConfigRevision(
  revision: Record<string, unknown> & { beforeConfig: unknown; afterConfig: unknown },
) {
  return {
    ...revision,
    beforeConfig: redactRevisionSnapshot(revision.beforeConfig),
    afterConfig: redactRevisionSnapshot(revision.afterConfig),
  };
}

@Injectable()
export class AgentsConfigService {
  constructor(
    @Inject(AGENT_REPO) private readonly agentRepo: IAgentRepository,
    @Inject(IssuesService) private readonly issuesService: IssuesService,
  ) {}

  /** GET /agents/me — return current agent identity with chain of command */
  async getMe(actor: Actor) {
    if (actor.type !== 'agent' || !actor.agentId) {
      throw new UnauthorizedException('Agent authentication required');
    }
    const agent = await this.agentRepo.findById(actor.agentId);
    if (!agent) throw new NotFoundException('Agent not found');
    const chainOfCommand = await this.agentRepo.getChainOfCommand(agent.id);
    return { ...agent, chainOfCommand };
  }

  /** GET /agents/me/inbox-lite — lightweight issue list for agent's inbox */
  async getInboxLite(actor: Actor) {
    if (actor.type !== 'agent' || !actor.agentId || !actor.companyId) {
      throw new UnauthorizedException('Agent authentication required');
    }
    const rows = await this.issuesService.list(actor.companyId, {
      assigneeAgentId: actor.agentId,
      status: 'todo,in_progress,blocked',
    });
    return rows.map((issue) => ({
      id: issue.id,
      identifier: issue.identifier,
      title: issue.title,
      status: issue.status,
      priority: issue.priority,
      projectId: issue.projectId,
      goalId: issue.goalId,
      parentId: issue.parentId,
      updatedAt: issue.updatedAt,
      activeRun: (issue as unknown as Record<string, unknown>).activeRun ?? null,
    }));
  }

  /** GET /agents/:id/configuration — redacted configuration view */
  async getConfiguration(id: string) {
    const agent = await this.agentRepo.findById(id);
    if (!agent) throw new NotFoundException('Agent not found');
    return redactAgentConfiguration(agent);
  }

  /** GET /agents/:id/config-revisions — list all config revisions */
  async listConfigRevisions(id: string) {
    const agent = await this.agentRepo.findById(id);
    if (!agent) throw new NotFoundException('Agent not found');
    const revisions = await this.agentRepo.listConfigRevisions(id);
    return revisions.map((r) =>
      redactConfigRevision(r as Record<string, unknown> & { beforeConfig: unknown; afterConfig: unknown }),
    );
  }

  /** GET /agents/:id/config-revisions/:revisionId — single revision detail */
  async getConfigRevision(id: string, revisionId: string) {
    const agent = await this.agentRepo.findById(id);
    if (!agent) throw new NotFoundException('Agent not found');
    const revision = await this.agentRepo.getConfigRevision(id, revisionId);
    if (!revision) throw new NotFoundException('Revision not found');
    return redactConfigRevision(
      revision as Record<string, unknown> & { beforeConfig: unknown; afterConfig: unknown },
    );
  }

  /** GET /companies/:companyId/agent-configurations — all agent configs for company */
  async listCompanyAgentConfigurations(companyId: string) {
    const rows = await this.agentRepo.findByCompany(companyId);
    return rows.map((row) => redactAgentConfiguration(row));
  }

  /** POST /agents/:id/config-revisions/:revisionId/rollback — rollback config to revision */
  async rollbackConfigRevision(id: string, revisionId: string, actor: Actor) {
    const existing = await this.agentRepo.findById(id);
    if (!existing) throw new NotFoundException('Agent not found');
    const updated = await this.agentRepo.rollbackConfigRevision(id, revisionId, {
      agentId: actor.agentId ?? null,
      userId: actor.userId ?? null,
    });
    if (!updated) throw new NotFoundException('Revision not found');
    return updated;
  }
}
