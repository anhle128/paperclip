import { Inject, Injectable } from '@nestjs/common';
import { eq, and, isNull, inArray, or, asc, desc, sql } from 'drizzle-orm';
import { issues, issueLabels, labels } from '@paperclipai/db';

import { DATABASE } from './database.module.js';
import type { Db } from '@paperclipai/db';
import type { Issue } from '../../core/entities/issue.entity.js';
import type { IIssueRepository, IssueListFilters } from '../../core/ports/issue.repository.js';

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

    // Enrich with labels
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

  private async withIssueLabels(rows: Issue[]): Promise<Issue[]> {
    if (rows.length === 0) return [];
    const issueIds = rows.map((row) => row.id);
    const labelRows = await this.db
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
