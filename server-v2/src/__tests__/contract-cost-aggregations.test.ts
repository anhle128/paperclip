import { describe, expect, it, vi, beforeEach } from 'vitest';

import type {
  ICostRepository,
  CostSummary,
  CostByAgent,
  CostByProvider,
  CostDateRange,
} from '../core/ports/cost.repository.js';

/**
 * Contract snapshot tests — verify cost aggregation endpoint response shapes
 * match the old Express server's output exactly.
 *
 * Endpoints tested:
 *   GET companies/:companyId/costs/summary       → CostSummary
 *   GET companies/:companyId/costs/by-agent       → CostByAgent[]
 *   GET companies/:companyId/costs/by-provider    → CostByProvider[]
 *   GET companies/:companyId/costs/finance-summary → { companyId, debitCents, creditCents, netCents, estimatedDebitCents, eventCount }
 *
 * Tests use CostsService with mocked ICostRepository and mocked finance bridge.
 */

// Mock old server bridges before importing CostsService
vi.mock('@paperclipai/server/services/finance', () => ({
  financeService: () => ({
    summary: vi.fn().mockResolvedValue({
      companyId: 'company-1',
      debitCents: 25000,
      creditCents: 5000,
      netCents: 20000,
      estimatedDebitCents: 3000,
      eventCount: 42,
    }),
    createEvent: vi.fn(),
    byBiller: vi.fn(),
    byKind: vi.fn(),
    list: vi.fn(),
  }),
}));

vi.mock('@paperclipai/server/services/budgets', () => ({
  budgetService: () => ({
    evaluateCostEvent: vi.fn(),
    overview: vi.fn(),
    upsertPolicy: vi.fn(),
    resolveIncident: vi.fn(),
  }),
}));

vi.mock('@paperclipai/server/services/quota-windows', () => ({
  fetchAllQuotaWindows: vi.fn().mockResolvedValue([]),
}));

// Import after mocks are set up
const { CostsService } = await import('../modules/costs/costs.service.js');

const MOCK_SUMMARY: CostSummary = {
  companyId: 'company-1',
  spendCents: 15000,
  budgetCents: 50000,
  utilizationPercent: 30,
};

const MOCK_BY_AGENT: CostByAgent[] = [
  {
    agentId: 'agent-1',
    agentName: 'Claude Dev',
    agentStatus: 'active',
    costCents: 8000,
    inputTokens: 120000,
    cachedInputTokens: 30000,
    outputTokens: 45000,
    apiRunCount: 5,
    subscriptionRunCount: 2,
    subscriptionCachedInputTokens: 10000,
    subscriptionInputTokens: 50000,
    subscriptionOutputTokens: 20000,
  },
  {
    agentId: 'agent-2',
    agentName: 'Codex QA',
    agentStatus: 'paused',
    costCents: 7000,
    inputTokens: 90000,
    cachedInputTokens: 20000,
    outputTokens: 35000,
    apiRunCount: 3,
    subscriptionRunCount: 1,
    subscriptionCachedInputTokens: 5000,
    subscriptionInputTokens: 30000,
    subscriptionOutputTokens: 15000,
  },
];

const MOCK_BY_PROVIDER: CostByProvider[] = [
  {
    provider: 'anthropic',
    biller: 'anthropic_api',
    billingType: 'api',
    model: 'claude-sonnet-4-20250514',
    costCents: 10000,
    inputTokens: 150000,
    cachedInputTokens: 40000,
    outputTokens: 60000,
    apiRunCount: 6,
    subscriptionRunCount: 0,
    subscriptionCachedInputTokens: 0,
    subscriptionInputTokens: 0,
    subscriptionOutputTokens: 0,
  },
  {
    provider: 'openai',
    biller: 'openai_api',
    billingType: 'api',
    model: 'o3',
    costCents: 5000,
    inputTokens: 60000,
    cachedInputTokens: 10000,
    outputTokens: 20000,
    apiRunCount: 2,
    subscriptionRunCount: 3,
    subscriptionCachedInputTokens: 15000,
    subscriptionInputTokens: 40000,
    subscriptionOutputTokens: 15000,
  },
];

function createMockCostRepo(): ICostRepository {
  return {
    createEvent: vi.fn(),
    summary: vi.fn().mockResolvedValue(MOCK_SUMMARY),
    byAgent: vi.fn().mockResolvedValue(MOCK_BY_AGENT),
    byProvider: vi.fn().mockResolvedValue(MOCK_BY_PROVIDER),
    byBiller: vi.fn().mockResolvedValue([]),
    byAgentModel: vi.fn().mockResolvedValue([]),
    windowSpend: vi.fn().mockResolvedValue([]),
    byProject: vi.fn().mockResolvedValue([]),
  };
}

describe('Contract: GET companies/:companyId/costs/summary', () => {
  it('response shape matches old server contract', async () => {
    const repo = createMockCostRepo();
    const service = new CostsService(repo, {} as any);
    const result = await service.summary('company-1');
    expect(result).toMatchSnapshot();
  });

  it('contains all required keys', async () => {
    const repo = createMockCostRepo();
    const service = new CostsService(repo, {} as any);
    const result = await service.summary('company-1');
    expect(Object.keys(result).sort()).toEqual(
      ['budgetCents', 'companyId', 'spendCents', 'utilizationPercent'],
    );
  });

  it('all values are correct types', async () => {
    const repo = createMockCostRepo();
    const service = new CostsService(repo, {} as any);
    const result = await service.summary('company-1');
    expect(typeof result.companyId).toBe('string');
    expect(typeof result.spendCents).toBe('number');
    expect(typeof result.budgetCents).toBe('number');
    expect(typeof result.utilizationPercent).toBe('number');
  });
});

describe('Contract: GET companies/:companyId/costs/by-agent', () => {
  it('response shape matches old server contract', async () => {
    const repo = createMockCostRepo();
    const service = new CostsService(repo, {} as any);
    const result = await service.byAgent('company-1');
    expect(result).toMatchSnapshot();
  });

  it('returns array with expected keys per item', async () => {
    const repo = createMockCostRepo();
    const service = new CostsService(repo, {} as any);
    const result = await service.byAgent('company-1');
    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBeGreaterThan(0);
    expect(Object.keys(result[0]).sort()).toEqual([
      'agentId', 'agentName', 'agentStatus', 'apiRunCount',
      'cachedInputTokens', 'costCents', 'inputTokens', 'outputTokens',
      'subscriptionCachedInputTokens', 'subscriptionInputTokens',
      'subscriptionOutputTokens', 'subscriptionRunCount',
    ]);
  });

  it('token and cost fields are numbers', async () => {
    const repo = createMockCostRepo();
    const service = new CostsService(repo, {} as any);
    const result = await service.byAgent('company-1');
    for (const row of result) {
      expect(typeof row.costCents).toBe('number');
      expect(typeof row.inputTokens).toBe('number');
      expect(typeof row.cachedInputTokens).toBe('number');
      expect(typeof row.outputTokens).toBe('number');
      expect(typeof row.apiRunCount).toBe('number');
      expect(typeof row.subscriptionRunCount).toBe('number');
    }
  });
});

describe('Contract: GET companies/:companyId/costs/by-provider', () => {
  it('response shape matches old server contract', async () => {
    const repo = createMockCostRepo();
    const service = new CostsService(repo, {} as any);
    const result = await service.byProvider('company-1');
    expect(result).toMatchSnapshot();
  });

  it('returns array with expected keys per item', async () => {
    const repo = createMockCostRepo();
    const service = new CostsService(repo, {} as any);
    const result = await service.byProvider('company-1');
    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBeGreaterThan(0);
    expect(Object.keys(result[0]).sort()).toEqual([
      'apiRunCount', 'biller', 'billingType', 'cachedInputTokens',
      'costCents', 'inputTokens', 'model', 'outputTokens', 'provider',
      'subscriptionCachedInputTokens', 'subscriptionInputTokens',
      'subscriptionOutputTokens', 'subscriptionRunCount',
    ]);
  });

  it('provider and model are strings', async () => {
    const repo = createMockCostRepo();
    const service = new CostsService(repo, {} as any);
    const result = await service.byProvider('company-1');
    for (const row of result) {
      expect(typeof row.provider).toBe('string');
      expect(typeof row.biller).toBe('string');
      expect(typeof row.billingType).toBe('string');
      expect(typeof row.model).toBe('string');
    }
  });
});

describe('Contract: GET companies/:companyId/costs/finance-summary', () => {
  it('response shape matches old server contract', async () => {
    const repo = createMockCostRepo();
    const service = new CostsService(repo, {} as any);
    const result = await service.financeSummary('company-1');
    expect(result).toMatchSnapshot();
  });

  it('contains all required keys', async () => {
    const repo = createMockCostRepo();
    const service = new CostsService(repo, {} as any);
    const result = await service.financeSummary('company-1');
    expect(Object.keys(result).sort()).toEqual(
      ['companyId', 'creditCents', 'debitCents', 'estimatedDebitCents', 'eventCount', 'netCents'],
    );
  });

  it('all values are correct types', async () => {
    const repo = createMockCostRepo();
    const service = new CostsService(repo, {} as any);
    const result = await service.financeSummary('company-1');
    expect(typeof result.companyId).toBe('string');
    expect(typeof result.debitCents).toBe('number');
    expect(typeof result.creditCents).toBe('number');
    expect(typeof result.netCents).toBe('number');
    expect(typeof result.estimatedDebitCents).toBe('number');
    expect(typeof result.eventCount).toBe('number');
  });
});
