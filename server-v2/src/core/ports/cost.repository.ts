import type { Cost } from '../entities/cost.entity.js';

export const COST_REPO = Symbol('COST_REPO');

export interface CostDateRange {
  from?: Date;
  to?: Date;
}

export interface CostSummary {
  companyId: string;
  spendCents: number;
  budgetCents: number;
  utilizationPercent: number;
}

export interface CostByAgent {
  agentId: string;
  agentName: string | null;
  agentStatus: string | null;
  costCents: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  apiRunCount: number;
  subscriptionRunCount: number;
  subscriptionCachedInputTokens: number;
  subscriptionInputTokens: number;
  subscriptionOutputTokens: number;
}

export interface CostByProvider {
  provider: string;
  biller: string;
  billingType: string;
  model: string;
  costCents: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  apiRunCount: number;
  subscriptionRunCount: number;
  subscriptionCachedInputTokens: number;
  subscriptionInputTokens: number;
  subscriptionOutputTokens: number;
}

export interface CostByBiller {
  biller: string;
  costCents: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  apiRunCount: number;
  subscriptionRunCount: number;
  subscriptionCachedInputTokens: number;
  subscriptionInputTokens: number;
  subscriptionOutputTokens: number;
  providerCount: number;
  modelCount: number;
}

export interface CostByAgentModel {
  agentId: string;
  agentName: string | null;
  provider: string;
  biller: string;
  billingType: string;
  model: string;
  costCents: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

export interface CostWindowSpendRow {
  provider: string;
  biller: string;
  window: string;
  windowHours: number;
  costCents: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

export interface CostByProject {
  projectId: string | null;
  projectName: string | null;
  costCents: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

export interface ICostRepository {
  createEvent(companyId: string, data: Omit<Cost, 'id' | 'createdAt'>): Promise<Cost>;
  summary(companyId: string, range?: CostDateRange): Promise<CostSummary>;
  byAgent(companyId: string, range?: CostDateRange): Promise<CostByAgent[]>;
  byProvider(companyId: string, range?: CostDateRange): Promise<CostByProvider[]>;
  byBiller(companyId: string, range?: CostDateRange): Promise<CostByBiller[]>;
  byAgentModel(companyId: string, range?: CostDateRange): Promise<CostByAgentModel[]>;
  windowSpend(companyId: string): Promise<CostWindowSpendRow[]>;
  byProject(companyId: string, range?: CostDateRange): Promise<CostByProject[]>;
}
