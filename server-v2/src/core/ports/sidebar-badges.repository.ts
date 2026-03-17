export const SIDEBAR_BADGES_REPO = Symbol('SIDEBAR_BADGES_REPO');

export interface SidebarBadgesData {
  approvals: number;
  failedRuns: number;
}

export interface ISidebarBadgesRepository {
  getActionableApprovalCount(companyId: string): Promise<number>;
  getFailedRunCount(companyId: string): Promise<number>;
  getPendingJoinRequestCount(companyId: string): Promise<number>;
}
