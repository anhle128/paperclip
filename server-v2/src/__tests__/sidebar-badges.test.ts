import { describe, expect, it, vi } from 'vitest';

import { SidebarBadgesService } from '../modules/sidebar-badges/sidebar-badges.service.js';
import type { ISidebarBadgesRepository } from '../core/ports/sidebar-badges.repository.js';
import type { IDashboardRepository } from '../core/ports/dashboard.repository.js';

function createMockBadgesRepo(overrides: Partial<ISidebarBadgesRepository> = {}): ISidebarBadgesRepository {
  return {
    getActionableApprovalCount: vi.fn().mockResolvedValue(3),
    getFailedRunCount: vi.fn().mockResolvedValue(1),
    getPendingJoinRequestCount: vi.fn().mockResolvedValue(2),
    ...overrides,
  };
}

function createMockDashboardRepo(overrides: Partial<IDashboardRepository> = {}): IDashboardRepository {
  return {
    findCompanyById: vi.fn().mockResolvedValue({ id: 'company-1', budgetMonthlyCents: 10000 }),
    getAgentStatusCounts: vi.fn().mockResolvedValue({ active: 3, running: 1, paused: 0, error: 0 }),
    getTaskStatusCounts: vi.fn().mockResolvedValue({ open: 0, inProgress: 0, blocked: 0, done: 0 }),
    getPendingApprovalCount: vi.fn().mockResolvedValue(0),
    getMonthSpendCents: vi.fn().mockResolvedValue(4500),
    getBudgetOverviewCounts: vi.fn().mockResolvedValue({
      activeIncidents: 0, pendingApprovals: 0, pausedAgents: 0, pausedProjects: 0,
    }),
    ...overrides,
  };
}

describe('SidebarBadgesService', () => {
  it('returns badge counts when canApproveJoins is true', async () => {
    const badgesRepo = createMockBadgesRepo();
    const dashboardRepo = createMockDashboardRepo();
    const service = new SidebarBadgesService(badgesRepo, dashboardRepo);

    const result = await service.getBadges('company-1', true);

    expect(result.approvals).toBe(3);
    expect(result.failedRuns).toBe(1);
    expect(result.joinRequests).toBe(2);
    // inbox = failedRuns(1) + alertsCount(0) + joinRequestCount(2) + approvalsCount(3)
    expect(result.inbox).toBe(6);
  });

  it('excludes join requests when canApproveJoins is false', async () => {
    const badgesRepo = createMockBadgesRepo();
    const dashboardRepo = createMockDashboardRepo();
    const service = new SidebarBadgesService(badgesRepo, dashboardRepo);

    const result = await service.getBadges('company-1', false);

    expect(result.joinRequests).toBe(0);
    expect(badgesRepo.getPendingJoinRequestCount).not.toHaveBeenCalled();
  });

  it('includes budget alert when utilization >= 80%', async () => {
    const badgesRepo = createMockBadgesRepo({
      getActionableApprovalCount: vi.fn().mockResolvedValue(0),
      getFailedRunCount: vi.fn().mockResolvedValue(0),
      getPendingJoinRequestCount: vi.fn().mockResolvedValue(0),
    });
    const dashboardRepo = createMockDashboardRepo({
      getMonthSpendCents: vi.fn().mockResolvedValue(8500),
      getAgentStatusCounts: vi.fn().mockResolvedValue({ active: 1, running: 0, paused: 0, error: 0 }),
    });
    const service = new SidebarBadgesService(badgesRepo, dashboardRepo);

    const result = await service.getBadges('company-1', false);

    // utilization = 8500/10000 * 100 = 85% >= 80 → budget alert = 1
    expect(result.inbox).toBe(1);
  });

  it('includes agent error alert when there are errored agents but no failed runs', async () => {
    const badgesRepo = createMockBadgesRepo({
      getActionableApprovalCount: vi.fn().mockResolvedValue(0),
      getFailedRunCount: vi.fn().mockResolvedValue(0),
      getPendingJoinRequestCount: vi.fn().mockResolvedValue(0),
    });
    const dashboardRepo = createMockDashboardRepo({
      getAgentStatusCounts: vi.fn().mockResolvedValue({ active: 1, running: 0, paused: 0, error: 2 }),
      getMonthSpendCents: vi.fn().mockResolvedValue(0),
    });
    const service = new SidebarBadgesService(badgesRepo, dashboardRepo);

    const result = await service.getBadges('company-1', false);

    // error agents > 0 AND no failed runs → agent error alert = 1
    expect(result.inbox).toBe(1);
  });

  it('does not double-count agent error when failed runs exist', async () => {
    const badgesRepo = createMockBadgesRepo({
      getActionableApprovalCount: vi.fn().mockResolvedValue(0),
      getFailedRunCount: vi.fn().mockResolvedValue(2),
      getPendingJoinRequestCount: vi.fn().mockResolvedValue(0),
    });
    const dashboardRepo = createMockDashboardRepo({
      getAgentStatusCounts: vi.fn().mockResolvedValue({ active: 1, running: 0, paused: 0, error: 2 }),
      getMonthSpendCents: vi.fn().mockResolvedValue(0),
    });
    const service = new SidebarBadgesService(badgesRepo, dashboardRepo);

    const result = await service.getBadges('company-1', false);

    // failed runs exist → agent error alert suppressed, only failedRuns count
    expect(result.inbox).toBe(2);
    expect(result.failedRuns).toBe(2);
  });
});
