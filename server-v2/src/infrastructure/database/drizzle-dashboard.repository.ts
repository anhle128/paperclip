import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, sql } from 'drizzle-orm';
import type { Db } from '@paperclipai/db';
import { agents, approvals, companies, costEvents, budgetIncidents, budgetPolicies, issues, projects } from '@paperclipai/db';

import { DATABASE } from './database.module.js';
import type {
  IDashboardRepository,
  AgentStatusCounts,
  TaskStatusCounts,
  CompanyBudgetInfo,
  BudgetOverviewCounts,
} from '../../core/ports/index.js';

@Injectable()
export class DrizzleDashboardRepository implements IDashboardRepository {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  async findCompanyById(companyId: string): Promise<CompanyBudgetInfo | null> {
    const row = await this.db
      .select({ id: companies.id, budgetMonthlyCents: companies.budgetMonthlyCents })
      .from(companies)
      .where(eq(companies.id, companyId))
      .then((rows) => rows[0] ?? null);
    return row;
  }

  async getAgentStatusCounts(companyId: string): Promise<AgentStatusCounts> {
    const rows = await this.db
      .select({ status: agents.status, count: sql<number>`count(*)` })
      .from(agents)
      .where(eq(agents.companyId, companyId))
      .groupBy(agents.status);

    const counts: AgentStatusCounts = { active: 0, running: 0, paused: 0, error: 0 };
    for (const row of rows) {
      const count = Number(row.count);
      // "idle" agents are operational — count them as active
      const bucket = row.status === 'idle' ? 'active' : row.status;
      if (bucket in counts) {
        counts[bucket as keyof AgentStatusCounts] += count;
      }
    }
    return counts;
  }

  async getTaskStatusCounts(companyId: string): Promise<TaskStatusCounts> {
    const rows = await this.db
      .select({ status: issues.status, count: sql<number>`count(*)` })
      .from(issues)
      .where(eq(issues.companyId, companyId))
      .groupBy(issues.status);

    const counts: TaskStatusCounts = { open: 0, inProgress: 0, blocked: 0, done: 0 };
    for (const row of rows) {
      const count = Number(row.count);
      if (row.status === 'in_progress') counts.inProgress += count;
      if (row.status === 'blocked') counts.blocked += count;
      if (row.status === 'done') counts.done += count;
      if (row.status !== 'done' && row.status !== 'cancelled') counts.open += count;
    }
    return counts;
  }

  async getPendingApprovalCount(companyId: string): Promise<number> {
    return this.db
      .select({ count: sql<number>`count(*)` })
      .from(approvals)
      .where(and(eq(approvals.companyId, companyId), eq(approvals.status, 'pending')))
      .then((rows) => Number(rows[0]?.count ?? 0));
  }

  async getMonthSpendCents(companyId: string): Promise<number> {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const [row] = await this.db
      .select({ monthSpend: sql<number>`coalesce(sum(${costEvents.costCents}), 0)::int` })
      .from(costEvents)
      .where(and(eq(costEvents.companyId, companyId), gte(costEvents.occurredAt, monthStart)));
    return Number(row?.monthSpend ?? 0);
  }

  async getBudgetOverviewCounts(companyId: string): Promise<BudgetOverviewCounts> {
    // Count active (open) incidents
    const activeIncidentRows = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(budgetIncidents)
      .where(and(eq(budgetIncidents.companyId, companyId), eq(budgetIncidents.status, 'open')));
    const activeIncidents = Number(activeIncidentRows[0]?.count ?? 0);

    // Count pending approvals from budget incidents
    const pendingApprovalRows = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(budgetIncidents)
      .innerJoin(approvals, eq(budgetIncidents.approvalId, approvals.id))
      .where(
        and(
          eq(budgetIncidents.companyId, companyId),
          eq(budgetIncidents.status, 'open'),
          eq(approvals.status, 'pending'),
        ),
      );
    const pendingApprovals = Number(pendingApprovalRows[0]?.count ?? 0);

    // Count paused agents and projects from budget policies
    const policyRows = await this.db
      .select({
        scopeType: budgetPolicies.scopeType,
        scopeId: budgetPolicies.scopeId,
      })
      .from(budgetPolicies)
      .where(eq(budgetPolicies.companyId, companyId));

    let pausedAgents = 0;
    let pausedProjects = 0;

    // Check agent paused status
    const agentScopeIds = policyRows.filter((r) => r.scopeType === 'agent').map((r) => r.scopeId);
    if (agentScopeIds.length > 0) {
      for (const agentId of agentScopeIds) {
        const [row] = await this.db
          .select({ status: agents.status })
          .from(agents)
          .where(eq(agents.id, agentId));
        if (row?.status === 'paused') pausedAgents++;
      }
    }

    // Check project paused status
    const projectScopeIds = policyRows.filter((r) => r.scopeType === 'project').map((r) => r.scopeId);
    if (projectScopeIds.length > 0) {
      for (const projectId of projectScopeIds) {
        const [row] = await this.db
          .select({ pausedAt: projects.pausedAt })
          .from(projects)
          .where(eq(projects.id, projectId));
        if (row?.pausedAt) pausedProjects++;
      }
    }

    return { activeIncidents, pendingApprovals, pausedAgents, pausedProjects };
  }
}
