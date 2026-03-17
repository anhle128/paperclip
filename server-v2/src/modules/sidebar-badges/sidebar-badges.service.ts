import { Inject, Injectable } from '@nestjs/common';

import {
  SIDEBAR_BADGES_REPO,
  type ISidebarBadgesRepository,
} from '../../core/ports/index.js';
import {
  DASHBOARD_REPO,
  type IDashboardRepository,
} from '../../core/ports/index.js';

export interface SidebarBadgesResponse {
  inbox: number;
  approvals: number;
  failedRuns: number;
  joinRequests: number;
}

@Injectable()
export class SidebarBadgesService {
  constructor(
    @Inject(SIDEBAR_BADGES_REPO) private readonly badgesRepo: ISidebarBadgesRepository,
    @Inject(DASHBOARD_REPO) private readonly dashboardRepo: IDashboardRepository,
  ) {}

  async getBadges(companyId: string, canApproveJoins: boolean): Promise<SidebarBadgesResponse> {
    const [approvalsCount, failedRuns, joinRequestCount] = await Promise.all([
      this.badgesRepo.getActionableApprovalCount(companyId),
      this.badgesRepo.getFailedRunCount(companyId),
      canApproveJoins ? this.badgesRepo.getPendingJoinRequestCount(companyId) : Promise.resolve(0),
    ]);

    // Compute dashboard summary for alerts calculation
    const [agentCounts, monthSpendCents, company] = await Promise.all([
      this.dashboardRepo.getAgentStatusCounts(companyId),
      this.dashboardRepo.getMonthSpendCents(companyId),
      this.dashboardRepo.findCompanyById(companyId),
    ]);

    const hasFailedRuns = failedRuns > 0;
    const monthBudgetCents = company?.budgetMonthlyCents ?? 0;
    const monthUtilizationPercent = monthBudgetCents > 0
      ? (monthSpendCents / monthBudgetCents) * 100
      : 0;

    const alertsCount =
      (agentCounts.error > 0 && !hasFailedRuns ? 1 : 0) +
      (monthBudgetCents > 0 && monthUtilizationPercent >= 80 ? 1 : 0);

    const inbox = failedRuns + alertsCount + joinRequestCount + approvalsCount;

    return {
      inbox,
      approvals: approvalsCount,
      failedRuns,
      joinRequests: joinRequestCount,
    };
  }
}
