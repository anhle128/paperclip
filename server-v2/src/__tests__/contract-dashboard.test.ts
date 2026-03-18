import { describe, expect, it, vi } from 'vitest';

import { DashboardService } from '../modules/dashboard/dashboard.service.js';
import type { IDashboardRepository } from '../core/ports/dashboard.repository.js';

/**
 * Contract snapshot test — verifies the GET companies/:companyId/dashboard
 * response shape matches the old Express server's output exactly.
 *
 * Old server response shape (server/src/services/dashboard.ts):
 * {
 *   companyId: string,
 *   agents: { active: number, running: number, paused: number, error: number },
 *   tasks: { open: number, inProgress: number, blocked: number, done: number },
 *   costs: { monthSpendCents: number, monthBudgetCents: number, monthUtilizationPercent: number },
 *   pendingApprovals: number,
 *   budgets: { activeIncidents: number, pendingApprovals: number, pausedAgents: number, pausedProjects: number },
 * }
 */

function createMockRepo(): IDashboardRepository {
  return {
    findCompanyById: vi.fn().mockResolvedValue({ id: 'company-1', budgetMonthlyCents: 50000 }),
    getAgentStatusCounts: vi.fn().mockResolvedValue({ active: 5, running: 2, paused: 1, error: 0 }),
    getTaskStatusCounts: vi.fn().mockResolvedValue({ open: 12, inProgress: 4, blocked: 2, done: 25 }),
    getPendingApprovalCount: vi.fn().mockResolvedValue(3),
    getMonthSpendCents: vi.fn().mockResolvedValue(15000),
    getBudgetOverviewCounts: vi.fn().mockResolvedValue({
      activeIncidents: 1, pendingApprovals: 2, pausedAgents: 0, pausedProjects: 1,
    }),
  };
}

describe('Contract: GET companies/:companyId/dashboard', () => {
  it('response shape matches old server contract', async () => {
    const repo = createMockRepo();
    const service = new DashboardService(repo);

    const result = await service.summary('company-1');

    // Snapshot the full response structure — any shape change will break this
    expect(result).toMatchSnapshot();
  });

  it('contains all required top-level keys', async () => {
    const repo = createMockRepo();
    const service = new DashboardService(repo);

    const result = await service.summary('company-1');

    expect(Object.keys(result).sort()).toEqual(
      ['agents', 'budgets', 'companyId', 'costs', 'pendingApprovals', 'tasks'],
    );
  });

  it('agents object has exact old-server keys', async () => {
    const repo = createMockRepo();
    const service = new DashboardService(repo);

    const result = await service.summary('company-1');

    expect(Object.keys(result.agents).sort()).toEqual(['active', 'error', 'paused', 'running']);
    expect(typeof result.agents.active).toBe('number');
    expect(typeof result.agents.running).toBe('number');
    expect(typeof result.agents.paused).toBe('number');
    expect(typeof result.agents.error).toBe('number');
  });

  it('tasks object has exact old-server keys', async () => {
    const repo = createMockRepo();
    const service = new DashboardService(repo);

    const result = await service.summary('company-1');

    expect(Object.keys(result.tasks).sort()).toEqual(['blocked', 'done', 'inProgress', 'open']);
    expect(typeof result.tasks.open).toBe('number');
    expect(typeof result.tasks.inProgress).toBe('number');
    expect(typeof result.tasks.blocked).toBe('number');
    expect(typeof result.tasks.done).toBe('number');
  });

  it('costs object has exact old-server keys', async () => {
    const repo = createMockRepo();
    const service = new DashboardService(repo);

    const result = await service.summary('company-1');

    expect(Object.keys(result.costs).sort()).toEqual(
      ['monthBudgetCents', 'monthSpendCents', 'monthUtilizationPercent'],
    );
    expect(typeof result.costs.monthSpendCents).toBe('number');
    expect(typeof result.costs.monthBudgetCents).toBe('number');
    expect(typeof result.costs.monthUtilizationPercent).toBe('number');
  });

  it('budgets object has exact old-server keys', async () => {
    const repo = createMockRepo();
    const service = new DashboardService(repo);

    const result = await service.summary('company-1');

    expect(Object.keys(result.budgets).sort()).toEqual(
      ['activeIncidents', 'pausedAgents', 'pausedProjects', 'pendingApprovals'],
    );
    expect(typeof result.budgets.activeIncidents).toBe('number');
    expect(typeof result.budgets.pendingApprovals).toBe('number');
    expect(typeof result.budgets.pausedAgents).toBe('number');
    expect(typeof result.budgets.pausedProjects).toBe('number');
  });

  it('pendingApprovals is a top-level number', async () => {
    const repo = createMockRepo();
    const service = new DashboardService(repo);

    const result = await service.summary('company-1');

    expect(typeof result.pendingApprovals).toBe('number');
  });
});
