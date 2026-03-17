import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import {
  DASHBOARD_REPO,
  type IDashboardRepository,
} from '../../core/ports/index.js';

export interface DashboardSummaryResponse {
  companyId: string;
  agents: { active: number; running: number; paused: number; error: number };
  tasks: { open: number; inProgress: number; blocked: number; done: number };
  costs: { monthSpendCents: number; monthBudgetCents: number; monthUtilizationPercent: number };
  pendingApprovals: number;
  budgets: { activeIncidents: number; pendingApprovals: number; pausedAgents: number; pausedProjects: number };
}

@Injectable()
export class DashboardService {
  constructor(
    @Inject(DASHBOARD_REPO) private readonly dashboardRepo: IDashboardRepository,
  ) {}

  async summary(companyId: string): Promise<DashboardSummaryResponse> {
    const company = await this.dashboardRepo.findCompanyById(companyId);
    if (!company) throw new NotFoundException('Company not found');

    const [agentCounts, taskCounts, pendingApprovals, monthSpendCents, budgetOverview] =
      await Promise.all([
        this.dashboardRepo.getAgentStatusCounts(companyId),
        this.dashboardRepo.getTaskStatusCounts(companyId),
        this.dashboardRepo.getPendingApprovalCount(companyId),
        this.dashboardRepo.getMonthSpendCents(companyId),
        this.dashboardRepo.getBudgetOverviewCounts(companyId),
      ]);

    const utilization =
      company.budgetMonthlyCents > 0
        ? (monthSpendCents / company.budgetMonthlyCents) * 100
        : 0;

    return {
      companyId,
      agents: agentCounts,
      tasks: taskCounts,
      costs: {
        monthSpendCents,
        monthBudgetCents: company.budgetMonthlyCents,
        monthUtilizationPercent: Number(utilization.toFixed(2)),
      },
      pendingApprovals,
      budgets: budgetOverview,
    };
  }
}
