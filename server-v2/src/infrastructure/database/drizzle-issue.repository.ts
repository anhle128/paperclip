import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { eq, and, isNull, inArray, or, asc, desc, sql } from 'drizzle-orm';
import {
  issues,
  issueLabels,
  labels,
  agents,
  companies,
  companyMemberships,
  goals,
  projects,
} from '@paperclipai/db';

import { DATABASE } from './database.module.js';
import type { Db } from '@paperclipai/db';
import type { Issue } from '../../core/entities/issue.entity.js';
import type {
  IIssueRepository,
  IssueListFilters,
  IssueCreateTransactionData,
  IssueUpdateTransactionData,
} from '../../core/ports/issue.repository.js';
import {
  resolveIssueGoalId,
  resolveNextIssueGoalId,
} from '@paperclipai/server/services/issue-goal-fallback';
import {
  defaultIssueExecutionWorkspaceSettingsForProject,
  parseProjectExecutionWorkspacePolicy,
} from '@paperclipai/server/services/execution-workspace-policy';

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

@Injectable()
export class DrizzleIssueRepository implements IIssueRepository {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  async findByCompany(companyId: string, filters?: IssueListFilters): Promise<Issue[]> {
    const conditions: ReturnType<typeof eq>[] = [
      eq(issues.companyId, companyId),
      isNull(issues.hiddenAt),
    ];

    if (filters?.status) {
      const statuses = filters.status.split(',').map((s) => s.trim());
      conditions.push(
        statuses.length === 1
          ? eq(issues.status, statuses[0])
          : inArray(issues.status, statuses),
      );
    }
    if (filters?.assigneeAgentId) {
      conditions.push(eq(issues.assigneeAgentId, filters.assigneeAgentId));
    }
    if (filters?.assigneeUserId) {
      conditions.push(eq(issues.assigneeUserId, filters.assigneeUserId));
    }
    if (filters?.projectId) {
      conditions.push(eq(issues.projectId, filters.projectId));
    }
    if (filters?.parentId) {
      conditions.push(eq(issues.parentId, filters.parentId));
    }
    if (filters?.labelId) {
      const labeledIssueIds = await this.db
        .select({ issueId: issueLabels.issueId })
        .from(issueLabels)
        .where(and(eq(issueLabels.companyId, companyId), eq(issueLabels.labelId, filters.labelId)));
      if (labeledIssueIds.length === 0) return [];
      conditions.push(inArray(issues.id, labeledIssueIds.map((row) => row.issueId)));
    }

    const rawSearch = filters?.q?.trim() ?? '';
    const hasSearch = rawSearch.length > 0;
    if (hasSearch) {
      const escaped = escapeLikePattern(rawSearch);
      const containsPattern = `%${escaped}%`;
      const titleMatch = sql<boolean>`${issues.title} ILIKE ${containsPattern} ESCAPE '\\'`;
      const identifierMatch = sql<boolean>`${issues.identifier} ILIKE ${containsPattern} ESCAPE '\\'`;
      const descriptionMatch = sql<boolean>`${issues.description} ILIKE ${containsPattern} ESCAPE '\\'`;
      conditions.push(or(titleMatch, identifierMatch, descriptionMatch)!);
    }

    const priorityOrder = sql`CASE ${issues.priority} WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END`;

    const rows = await this.db
      .select()
      .from(issues)
      .where(and(...conditions))
      .orderBy(asc(priorityOrder), desc(issues.updatedAt));

    return this.withIssueLabels(rows as Issue[]);
  }

  async findById(id: string): Promise<Issue | null> {
    const rows = await this.db
      .select()
      .from(issues)
      .where(eq(issues.id, id));
    if (!rows[0]) return null;
    const [enriched] = await this.withIssueLabels([rows[0] as Issue]);
    return enriched;
  }

  async findByIdentifier(identifier: string): Promise<Issue | null> {
    const rows = await this.db
      .select()
      .from(issues)
      .where(eq(issues.identifier, identifier.toUpperCase()));
    if (!rows[0]) return null;
    const [enriched] = await this.withIssueLabels([rows[0] as Issue]);
    return enriched;
  }

  async create(data: Omit<Issue, 'id' | 'createdAt' | 'updatedAt'>): Promise<Issue> {
    const rows = await this.db.insert(issues).values(data).returning();
    return rows[0] as Issue;
  }

  async update(id: string, data: Partial<Issue>): Promise<Issue | null> {
    const rows = await this.db
      .update(issues)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(issues.id, id))
      .returning();
    return (rows[0] as Issue) ?? null;
  }

  async delete(id: string): Promise<boolean> {
    const rows = await this.db
      .delete(issues)
      .where(eq(issues.id, id))
      .returning();
    return rows.length > 0;
  }

  async createInTransaction(data: IssueCreateTransactionData): Promise<Issue> {
    const { companyId, issueData, labelIds } = data;

    return this.db.transaction(async (tx) => {
      const defaultGoal = await this.getDefaultCompanyGoalTx(tx, companyId);

      // Resolve execution workspace settings from project if not provided
      let executionWorkspaceSettings =
        (issueData.executionWorkspaceSettings as Record<string, unknown> | null) ?? null;
      if (executionWorkspaceSettings == null && issueData.projectId) {
        const project = await tx
          .select({ executionWorkspacePolicy: projects.executionWorkspacePolicy })
          .from(projects)
          .where(and(eq(projects.id, issueData.projectId), eq(projects.companyId, companyId)))
          .then((rows) => rows[0] ?? null);
        executionWorkspaceSettings =
          defaultIssueExecutionWorkspaceSettingsForProject(
            parseProjectExecutionWorkspacePolicy(project?.executionWorkspacePolicy),
          ) as Record<string, unknown> | null;
      }

      // Generate issue number and identifier
      const [company] = await tx
        .update(companies)
        .set({ issueCounter: sql`${companies.issueCounter} + 1` })
        .where(eq(companies.id, companyId))
        .returning({ issueCounter: companies.issueCounter, issuePrefix: companies.issuePrefix });

      const issueNumber = company.issueCounter;
      const identifier = `${company.issuePrefix}-${issueNumber}`;

      // Resolve goal with fallback
      const goalId = resolveIssueGoalId({
        projectId: issueData.projectId,
        goalId: issueData.goalId,
        defaultGoalId: defaultGoal?.id ?? null,
      });

      const values = {
        ...issueData,
        goalId,
        companyId,
        issueNumber,
        identifier,
        ...(executionWorkspaceSettings ? { executionWorkspaceSettings } : {}),
      };

      const [issue] = await tx.insert(issues).values(values).returning();

      if (labelIds && labelIds.length > 0) {
        await this.syncLabelsTx(tx, issue.id, companyId, labelIds);
      }

      const [enriched] = await this.withIssueLabelsInTx(tx, [issue as Issue]);
      return enriched;
    });
  }

  async updateInTransaction(
    id: string,
    companyId: string,
    data: IssueUpdateTransactionData,
  ): Promise<Issue | null> {
    const { patch, labelIds } = data;

    return this.db.transaction(async (tx) => {
      // Fetch existing for goal fallback
      const existing = await tx
        .select()
        .from(issues)
        .where(eq(issues.id, id))
        .then((rows) => rows[0] ?? null);
      if (!existing) return null;

      const defaultGoal = await this.getDefaultCompanyGoalTx(tx, existing.companyId);

      // Resolve goal with fallback
      patch.goalId = resolveNextIssueGoalId({
        currentProjectId: existing.projectId,
        currentGoalId: existing.goalId,
        projectId: patch.projectId,
        goalId: patch.goalId,
        defaultGoalId: defaultGoal?.id ?? null,
      });

      const updated = await tx
        .update(issues)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(issues.id, id))
        .returning()
        .then((rows) => rows[0] ?? null);
      if (!updated) return null;

      if (labelIds !== undefined) {
        await this.syncLabelsTx(tx, updated.id, existing.companyId, labelIds);
      }

      const [enriched] = await this.withIssueLabelsInTx(tx, [updated as Issue]);
      return enriched;
    });
  }

  async assertAssignableAgent(companyId: string, agentId: string): Promise<void> {
    const assignee = await this.db
      .select({ id: agents.id, companyId: agents.companyId, status: agents.status })
      .from(agents)
      .where(eq(agents.id, agentId))
      .then((rows) => rows[0] ?? null);

    if (!assignee) throw new NotFoundException('Assignee agent not found');
    if (assignee.companyId !== companyId) {
      throw new UnprocessableEntityException('Assignee must belong to same company');
    }
    if (assignee.status === 'pending_approval') {
      throw new ConflictException('Cannot assign work to pending approval agents');
    }
    if (assignee.status === 'terminated') {
      throw new ConflictException('Cannot assign work to terminated agents');
    }
  }

  async assertAssignableUser(companyId: string, userId: string): Promise<void> {
    const membership = await this.db
      .select({ id: companyMemberships.id })
      .from(companyMemberships)
      .where(
        and(
          eq(companyMemberships.companyId, companyId),
          eq(companyMemberships.principalType, 'user'),
          eq(companyMemberships.principalId, userId),
          eq(companyMemberships.status, 'active'),
        ),
      )
      .then((rows) => rows[0] ?? null);

    if (!membership) {
      throw new NotFoundException('Assignee user not found');
    }
  }

  async getDefaultCompanyGoal(companyId: string): Promise<{ id: string } | null> {
    return this.getDefaultCompanyGoalTx(this.db, companyId);
  }

  async getProjectExecutionWorkspacePolicy(projectId: string, companyId: string): Promise<unknown> {
    const project = await this.db
      .select({ executionWorkspacePolicy: projects.executionWorkspacePolicy })
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.companyId, companyId)))
      .then((rows) => rows[0] ?? null);
    return project?.executionWorkspacePolicy ?? null;
  }

  // --- Private helpers ---

  private async getDefaultCompanyGoalTx(
    dbOrTx: Pick<Db, 'select'>,
    companyId: string,
  ): Promise<{ id: string } | null> {
    // Active root goal first
    const activeRootGoal = await dbOrTx
      .select({ id: goals.id })
      .from(goals)
      .where(
        and(
          eq(goals.companyId, companyId),
          eq(goals.level, 'company'),
          eq(goals.status, 'active'),
          isNull(goals.parentId),
        ),
      )
      .orderBy(asc(goals.createdAt))
      .then((rows) => rows[0] ?? null);
    if (activeRootGoal) return activeRootGoal;

    // Any root goal
    const anyRootGoal = await dbOrTx
      .select({ id: goals.id })
      .from(goals)
      .where(
        and(
          eq(goals.companyId, companyId),
          eq(goals.level, 'company'),
          isNull(goals.parentId),
        ),
      )
      .orderBy(asc(goals.createdAt))
      .then((rows) => rows[0] ?? null);
    if (anyRootGoal) return anyRootGoal;

    // Any company-level goal
    return dbOrTx
      .select({ id: goals.id })
      .from(goals)
      .where(and(eq(goals.companyId, companyId), eq(goals.level, 'company')))
      .orderBy(asc(goals.createdAt))
      .then((rows) => rows[0] ?? null);
  }

  private async syncLabelsTx(
    tx: any,
    issueId: string,
    companyId: string,
    labelIds: string[],
  ): Promise<void> {
    const deduped = [...new Set(labelIds)];

    // Validate labels exist in company
    if (deduped.length > 0) {
      const existing = await tx
        .select({ id: labels.id })
        .from(labels)
        .where(and(eq(labels.companyId, companyId), inArray(labels.id, deduped)));
      if (existing.length !== deduped.length) {
        throw new UnprocessableEntityException('One or more labels are invalid for this company');
      }
    }

    // Full replacement: delete existing, insert new
    await tx.delete(issueLabels).where(eq(issueLabels.issueId, issueId));
    if (deduped.length === 0) return;
    await tx.insert(issueLabels).values(
      deduped.map((labelId) => ({ issueId, labelId, companyId })),
    );
  }

  private async withIssueLabels(rows: Issue[]): Promise<Issue[]> {
    return this.withIssueLabelsInTx(this.db, rows);
  }

  private async withIssueLabelsInTx(dbOrTx: any, rows: Issue[]): Promise<Issue[]> {
    if (rows.length === 0) return [];
    const issueIds = rows.map((row) => row.id);
    const labelRows = await dbOrTx
      .select({
        issueId: issueLabels.issueId,
        label: labels,
      })
      .from(issueLabels)
      .innerJoin(labels, eq(issueLabels.labelId, labels.id))
      .where(inArray(issueLabels.issueId, issueIds))
      .orderBy(asc(labels.name), asc(labels.id));

    const labelsByIssueId = new Map<string, typeof labels.$inferSelect[]>();
    for (const row of labelRows) {
      const existing = labelsByIssueId.get(row.issueId);
      if (existing) existing.push(row.label);
      else labelsByIssueId.set(row.issueId, [row.label]);
    }

    return rows.map((row) => {
      const issueLabelsArr = labelsByIssueId.get(row.id) ?? [];
      return {
        ...row,
        labels: issueLabelsArr,
        labelIds: issueLabelsArr.map((l) => l.id),
      } as Issue;
    });
  }
}
