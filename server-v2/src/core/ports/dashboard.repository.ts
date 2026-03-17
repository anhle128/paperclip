export const DASHBOARD_REPO = Symbol('DASHBOARD_REPO');

export interface AgentStatusCounts {
  active: number;
  running: number;
  paused: number;
  error: number;
}

export interface TaskStatusCounts {
  open: number;
  inProgress: number;
  blocked: number;
  done: number;
}

export interface CompanyBudgetInfo {
  id: string;
  budgetMonthlyCents: number;
}

export interface BudgetOverviewCounts {
  activeIncidents: number;
  pendingApprovals: number;
  pausedAgents: number;
  pausedProjects: number;
}

export interface IDashboardRepository {
  findCompanyById(companyId: string): Promise<CompanyBudgetInfo | null>;
  getAgentStatusCounts(companyId: string): Promise<AgentStatusCounts>;
  getTaskStatusCounts(companyId: string): Promise<TaskStatusCounts>;
  getPendingApprovalCount(companyId: string): Promise<number>;
  getMonthSpendCents(companyId: string): Promise<number>;
  getBudgetOverviewCounts(companyId: string): Promise<BudgetOverviewCounts>;
}
