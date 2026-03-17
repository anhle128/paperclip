import type { Agent } from '../entities/agent.entity.js';

export const AGENT_REPO = Symbol('AGENT_REPO');

export interface IAgentRepository {
  findByCompany(companyId: string): Promise<Agent[]>;
  findById(id: string): Promise<Agent | null>;
  create(data: Omit<Agent, 'id' | 'createdAt' | 'updatedAt'>): Promise<Agent>;
  update(id: string, data: Partial<Agent>): Promise<Agent | null>;
  delete(id: string): Promise<boolean>;
}
