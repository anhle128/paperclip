import type { Agent } from '../entities/agent.entity.js';

export const AGENT_REPO = Symbol('AGENT_REPO');

export interface AgentWithUrlKey extends Agent {
  urlKey: string;
  permissions: Record<string, unknown> & { canCreateAgents: boolean };
}

export interface ChainOfCommandEntry {
  id: string;
  name: string;
  role: string;
  title: string | null;
}

export interface ResolveByReferenceResult {
  agent: AgentWithUrlKey | null;
  ambiguous: boolean;
}

export interface IAgentRepository {
  findByCompany(companyId: string, options?: { includeTerminated?: boolean }): Promise<AgentWithUrlKey[]>;
  findById(id: string): Promise<AgentWithUrlKey | null>;
  create(companyId: string, data: Partial<Agent>): Promise<AgentWithUrlKey>;
  update(id: string, data: Partial<Agent>, options?: { recordRevision?: { createdByAgentId?: string | null; createdByUserId?: string | null; source?: string } }): Promise<AgentWithUrlKey | null>;
  remove(id: string): Promise<AgentWithUrlKey | null>;
  getChainOfCommand(agentId: string): Promise<ChainOfCommandEntry[]>;
  resolveByReference(companyId: string, reference: string): Promise<ResolveByReferenceResult>;
  /** Get shortname rows for collision detection */
  getShortnameRows(companyId: string): Promise<{ id: string; name: string; status: string }[]>;
  /** Set status to paused with reason and cancel active work */
  pause(id: string, reason?: 'manual' | 'budget' | 'system'): Promise<AgentWithUrlKey | null>;
  /** Resume a paused agent back to idle */
  resume(id: string): Promise<AgentWithUrlKey | null>;
  /** Terminate agent and revoke all API keys */
  terminate(id: string): Promise<AgentWithUrlKey | null>;
  /** Transition pending_approval → idle after hire approval */
  activatePendingApproval(id: string): Promise<AgentWithUrlKey | null>;
  /** List config revisions for an agent ordered by createdAt desc */
  listConfigRevisions(agentId: string): Promise<Record<string, unknown>[]>;
  /** Get a single config revision by agent + revision ID */
  getConfigRevision(agentId: string, revisionId: string): Promise<Record<string, unknown> | null>;
  /** Rollback agent config to a previous revision snapshot */
  rollbackConfigRevision(
    agentId: string,
    revisionId: string,
    actor: { agentId?: string | null; userId?: string | null },
  ): Promise<AgentWithUrlKey | null>;
}
