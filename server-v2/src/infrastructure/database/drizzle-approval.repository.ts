import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '@paperclipai/db';
import { approvals, approvalComments, issueApprovals, issues } from '@paperclipai/db';

import { DATABASE } from './database.module.js';
import type { Approval } from '../../core/entities/approval.entity.js';
import type { IApprovalRepository, ApprovalComment } from '../../core/ports/approval.repository.js';

@Injectable()
export class DrizzleApprovalRepository implements IApprovalRepository {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  async findByCompany(companyId: string, status?: string): Promise<Approval[]> {
    const conditions = [eq(approvals.companyId, companyId)];
    if (status) conditions.push(eq(approvals.status, status));
    return this.db.select().from(approvals).where(and(...conditions));
  }

  async findById(id: string): Promise<Approval | null> {
    return this.db
      .select()
      .from(approvals)
      .where(eq(approvals.id, id))
      .then((rows) => rows[0] ?? null);
  }

  async create(
    companyId: string,
    data: Omit<Approval, 'id' | 'companyId' | 'createdAt'>,
  ): Promise<Approval> {
    return this.db
      .insert(approvals)
      .values({ ...data, companyId })
      .returning()
      .then((rows) => rows[0]);
  }

  async update(
    id: string,
    data: Partial<Omit<Approval, 'id' | 'companyId' | 'createdAt'>>,
  ): Promise<Approval | null> {
    return this.db
      .update(approvals)
      .set(data)
      .where(eq(approvals.id, id))
      .returning()
      .then((rows) => rows[0] ?? null);
  }

  async updateWhereStatus(
    id: string,
    allowedStatuses: string[],
    data: Partial<Omit<Approval, 'id' | 'companyId' | 'createdAt'>>,
  ): Promise<Approval | null> {
    return this.db
      .update(approvals)
      .set(data)
      .where(and(eq(approvals.id, id), inArray(approvals.status, allowedStatuses)))
      .returning()
      .then((rows) => rows[0] ?? null);
  }

  async listComments(approvalId: string): Promise<ApprovalComment[]> {
    return this.db
      .select()
      .from(approvalComments)
      .where(eq(approvalComments.approvalId, approvalId))
      .orderBy(asc(approvalComments.createdAt));
  }

  async addComment(
    approvalId: string,
    companyId: string,
    body: string,
    actor: { agentId?: string; userId?: string },
  ): Promise<ApprovalComment> {
    return this.db
      .insert(approvalComments)
      .values({
        companyId,
        approvalId,
        authorAgentId: actor.agentId ?? null,
        authorUserId: actor.userId ?? null,
        body,
      })
      .returning()
      .then((rows) => rows[0]);
  }

  async listIssuesForApproval(approvalId: string): Promise<Record<string, unknown>[]> {
    return this.db
      .select({
        id: issues.id,
        companyId: issues.companyId,
        projectId: issues.projectId,
        goalId: issues.goalId,
        parentId: issues.parentId,
        title: issues.title,
        description: issues.description,
        status: issues.status,
        priority: issues.priority,
        assigneeAgentId: issues.assigneeAgentId,
        createdByAgentId: issues.createdByAgentId,
        createdByUserId: issues.createdByUserId,
        issueNumber: issues.issueNumber,
        identifier: issues.identifier,
        requestDepth: issues.requestDepth,
        billingCode: issues.billingCode,
        startedAt: issues.startedAt,
        completedAt: issues.completedAt,
        cancelledAt: issues.cancelledAt,
        createdAt: issues.createdAt,
        updatedAt: issues.updatedAt,
      })
      .from(issueApprovals)
      .innerJoin(issues, eq(issueApprovals.issueId, issues.id))
      .where(eq(issueApprovals.approvalId, approvalId))
      .orderBy(desc(issueApprovals.createdAt));
  }

  async linkIssues(
    approvalId: string,
    companyId: string,
    issueIds: string[],
    actor: { agentId?: string | null; userId?: string | null },
  ): Promise<void> {
    if (issueIds.length === 0) return;
    const uniqueIds = Array.from(new Set(issueIds));

    // Validate all issues exist and belong to same company
    const rows = await this.db
      .select({ id: issues.id, companyId: issues.companyId })
      .from(issues)
      .where(inArray(issues.id, uniqueIds));

    if (rows.length !== uniqueIds.length) {
      throw new Error('One or more issues not found');
    }
    for (const row of rows) {
      if (row.companyId !== companyId) {
        throw new Error('Issue and approval must belong to the same company');
      }
    }

    await this.db
      .insert(issueApprovals)
      .values(
        uniqueIds.map((issueId) => ({
          companyId,
          issueId,
          approvalId,
          linkedByAgentId: actor.agentId ?? null,
          linkedByUserId: actor.userId ?? null,
        })),
      )
      .onConflictDoNothing();
  }
}
