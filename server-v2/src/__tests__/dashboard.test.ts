import { describe, expect, it, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';

import { DashboardService } from '../modules/dashboard/dashboard.service.js';
import type { IDashboardRepository } from '../core/ports/dashboard.repository.js';

function createMockRepo(overrides: Partial<IDashboardRepository> = {}): IDashboardRepository {
  return {
    findCompanyById: vi.fn().mockResolvedValue({ id: 'company-1', budgetMonthlyCents: 10000 }),
    getAgentStatusCounts: vi.fn().mockResolvedValue({ active: 3, running: 1, paused: 0, error: 0 }),
    getTaskStatusCounts: vi.fn().mockResolvedValue({ open: 5, inProgress: 2, blocked: 1, done: 10 }),
    getPendingApprovalCount: vi.fn().mockResolvedValue(2),
    getMonthSpendCents: vi.fn().mockResolvedValue(4500),
    getBudgetOverviewCounts: vi.fn().mockResolvedValue({
      activeIncidents: 0, pendingApprovals: 1, pausedAgents: 0, pausedProjects: 0,
    }),
    ...overrides,
  };
}

describe('DashboardService', () => {
  it('returns a full dashboard summary for a valid company', async () => {
    const repo = createMockRepo();
    const service = new DashboardService(repo);

    const result = await service.summary('company-1');

    expect(result).toEqual({
      companyId: 'company-1',
      agents: { active: 3, running: 1, paused: 0, error: 0 },
      tasks: { open: 5, inProgress: 2, blocked: 1, done: 10 },
      costs: {
        monthSpendCents: 4500,
        monthBudgetCents: 10000,
        monthUtilizationPercent: 45,
      },
      pendingApprovals: 2,
      budgets: { activeIncidents: 0, pendingApprovals: 1, pausedAgents: 0, pausedProjects: 0 },
    });
  });

  it('throws NotFoundException when company does not exist', async () => {
    const repo = createMockRepo({
      findCompanyById: vi.fn().mockResolvedValue(null),
    });
    const service = new DashboardService(repo);

    await expect(service.summary('non-existent')).rejects.toThrow(NotFoundException);
  });

  it('computes 0% utilization when budget is 0', async () => {
    const repo = createMockRepo({
      findCompanyById: vi.fn().mockResolvedValue({ id: 'company-1', budgetMonthlyCents: 0 }),
      getMonthSpendCents: vi.fn().mockResolvedValue(500),
    });
    const service = new DashboardService(repo);

    const result = await service.summary('company-1');

    expect(result.costs.monthUtilizationPercent).toBe(0);
  });

  it('rounds utilization to 2 decimal places', async () => {
    const repo = createMockRepo({
      findCompanyById: vi.fn().mockResolvedValue({ id: 'company-1', budgetMonthlyCents: 3000 }),
      getMonthSpendCents: vi.fn().mockResolvedValue(1000),
    });
    const service = new DashboardService(repo);

    const result = await service.summary('company-1');

    // 1000 / 3000 * 100 = 33.333... → 33.33
    expect(result.costs.monthUtilizationPercent).toBe(33.33);
  });
});
