import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';

import { approvals, issueApprovals, issues, agents, type Db } from '@paperclipai/db';
import { DATABASE } from '../../infrastructure/database/index.js';
import { logActivity } from '@paperclipai/server/services/activity-log';
import { redactEventPayload } from '@paperclipai/server/redaction';
import type { Actor } from '../../common/types/actor.types.js';

function getActorInfo(actor: Actor) {
  return {
    actorType: actor.type === 'agent' ? ('agent' as const) : ('user' as const),
    actorId: actor.type === 'agent' ? (actor.agentId ?? 'unknown') : (actor.userId ?? 'board'),
    agentId: actor.agentId ?? null,
    runId: actor.runId ?? null,
  };
}

@Injectable()
export class IssuesApprovalsService {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  /** List all approvals linked to an issue. */
  async listApprovalsForIssue(issueId: string): Promise<Record<string, unknown>[]> {
    const result = await this.db
      .select({
        id: approvals.id,
        companyId: approvals.companyId,
        type: approvals.type,
        requestedByAgentId: approvals.requestedByAgentId,
        requestedByUserId: approvals.requestedByUserId,
        status: approvals.status,
        payload: approvals.payload,
        decisionNote: approvals.decisionNote,
        decidedByUserId: approvals.decidedByUserId,
        decidedAt: approvals.decidedAt,
        createdAt: approvals.createdAt,
        updatedAt: approvals.updatedAt,
      })
      .from(issueApprovals)
      .innerJoin(approvals, eq(issueApprovals.approvalId, approvals.id))
      .where(eq(issueApprovals.issueId, issueId))
      .orderBy(desc(issueApprovals.createdAt));

    return result.map((approval) => ({
      ...approval,
      payload: redactEventPayload(approval.payload as Record<string, unknown>) ?? {},
    }));
  }

  /** Link an approval to an issue. Returns updated approval list. */
  async link(
    issueId: string,
    approvalId: string,
    actor: Actor,
  ): Promise<{ companyId: string; approvals: Record<string, unknown>[] }> {
    const issue = await this.getIssue(issueId);
    if (!issue) throw new NotFoundException('Issue not found');

    await this.assertCanManageLinks(actor, issue.companyId);

    const approval = await this.getApproval(approvalId);
    if (!approval) throw new NotFoundException('Approval not found');
    if (issue.companyId !== approval.companyId) {
      throw new UnprocessableEntityException('Issue and approval must belong to the same company');
    }

    const actorInfo = getActorInfo(actor);
    await this.db
      .insert(issueApprovals)
      .values({
        companyId: issue.companyId,
        issueId,
        approvalId,
        linkedByAgentId: actorInfo.agentId,
        linkedByUserId: actorInfo.actorType === 'user' ? actorInfo.actorId : null,
      })
      .onConflictDoNothing();

    await logActivity(this.db, {
      companyId: issue.companyId,
      actorType: actorInfo.actorType,
      actorId: actorInfo.actorId,
      agentId: actorInfo.agentId,
      runId: actorInfo.runId,
      action: 'issue.approval_linked',
      entityType: 'issue',
      entityId: issue.id,
      details: { approvalId },
    });

    const list = await this.listApprovalsForIssue(issueId);
    return { companyId: issue.companyId, approvals: list };
  }

  /** Unlink an approval from an issue. */
  async unlink(
    issueId: string,
    approvalId: string,
    actor: Actor,
  ): Promise<{ companyId: string }> {
    const issue = await this.getIssue(issueId);
    if (!issue) throw new NotFoundException('Issue not found');

    await this.assertCanManageLinks(actor, issue.companyId);

    // Validate approval exists and same company
    const approval = await this.getApproval(approvalId);
    if (!approval) throw new NotFoundException('Approval not found');
    if (issue.companyId !== approval.companyId) {
      throw new UnprocessableEntityException('Issue and approval must belong to the same company');
    }

    await this.db
      .delete(issueApprovals)
      .where(and(eq(issueApprovals.issueId, issueId), eq(issueApprovals.approvalId, approvalId)));

    const actorInfo = getActorInfo(actor);
    await logActivity(this.db, {
      companyId: issue.companyId,
      actorType: actorInfo.actorType,
      actorId: actorInfo.actorId,
      agentId: actorInfo.agentId,
      runId: actorInfo.runId,
      action: 'issue.approval_unlinked',
      entityType: 'issue',
      entityId: issue.id,
      details: { approvalId },
    });

    return { companyId: issue.companyId };
  }

  private async getIssue(issueId: string) {
    const rows = await this.db.select().from(issues).where(eq(issues.id, issueId));
    return rows[0] ?? null;
  }

  private async getApproval(approvalId: string) {
    const rows = await this.db.select().from(approvals).where(eq(approvals.id, approvalId));
    return rows[0] ?? null;
  }

  /** Board always allowed; agents need CEO role or canCreateAgents permission. */
  private async assertCanManageLinks(actor: Actor, companyId: string): Promise<void> {
    if (actor.type === 'board') return;
    if (!actor.agentId) throw new ForbiddenException('Agent authentication required');

    const rows = await this.db
      .select({ companyId: agents.companyId, role: agents.role, permissions: agents.permissions })
      .from(agents)
      .where(eq(agents.id, actor.agentId));
    const agentRow = rows[0] ?? null;

    if (!agentRow || agentRow.companyId !== companyId) {
      throw new ForbiddenException('Forbidden');
    }
    if (agentRow.role === 'ceo') return;
    const perms = agentRow.permissions as Record<string, unknown> | null;
    if (perms && Boolean(perms.canCreateAgents)) return;

    throw new ForbiddenException('Missing permission to link approvals');
  }
}
