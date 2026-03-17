import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { eq, and, isNull, inArray, or, sql } from 'drizzle-orm';
import { issues, agents, heartbeatRuns } from '@paperclipai/db';

import { DATABASE } from './database.module.js';
import type { Db } from '@paperclipai/db';
import type { Issue } from '../../core/entities/issue.entity.js';

const TERMINAL_HEARTBEAT_RUN_STATUSES = new Set([
  'succeeded', 'failed', 'cancelled', 'timed_out',
]);

function sameRunLock(checkoutRunId: string | null, actorRunId: string | null): boolean {
  if (actorRunId) return checkoutRunId === actorRunId;
  return checkoutRunId == null;
}

/**
 * Checkout and release operations extracted from DrizzleIssueRepository
 * to keep file sizes manageable.
 */
@Injectable()
export class DrizzleIssueCheckoutRepository {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  async checkout(
    id: string,
    agentId: string,
    expectedStatuses: string[],
    checkoutRunId: string | null,
  ): Promise<Issue> {
    // Validate agent is assignable
    const agent = await this.db
      .select({ id: agents.id, companyId: agents.companyId, status: agents.status })
      .from(agents)
      .where(eq(agents.id, agentId))
      .then((rows) => rows[0] ?? null);
    if (!agent) throw new NotFoundException('Agent not found');
    if (agent.status === 'pending_approval' || agent.status === 'terminated') {
      throw new ConflictException('Agent is not in assignable state');
    }

    const issueRow = await this.db
      .select({ companyId: issues.companyId })
      .from(issues)
      .where(eq(issues.id, id))
      .then((rows) => rows[0] ?? null);
    if (!issueRow) throw new NotFoundException('Issue not found');
    if (issueRow.companyId !== agent.companyId) {
      throw new ConflictException('Agent does not belong to the same company');
    }

    const now = new Date();
    const sameRunAssigneeCondition = checkoutRunId
      ? and(
          eq(issues.assigneeAgentId, agentId),
          or(isNull(issues.checkoutRunId), eq(issues.checkoutRunId, checkoutRunId)),
        )
      : and(eq(issues.assigneeAgentId, agentId), isNull(issues.checkoutRunId));
    const executionLockCondition = checkoutRunId
      ? or(isNull(issues.executionRunId), eq(issues.executionRunId, checkoutRunId))
      : isNull(issues.executionRunId);

    const updated = await this.db
      .update(issues)
      .set({
        assigneeAgentId: agentId,
        assigneeUserId: null,
        checkoutRunId,
        executionRunId: checkoutRunId,
        status: 'in_progress',
        startedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(issues.id, id),
          inArray(issues.status, expectedStatuses),
          or(isNull(issues.assigneeAgentId), sameRunAssigneeCondition),
          executionLockCondition,
        ),
      )
      .returning()
      .then((rows) => rows[0] ?? null);

    if (updated) return updated as Issue;

    // Fallback: check current state for adoption or conflict
    const current = await this.db
      .select({
        id: issues.id,
        status: issues.status,
        assigneeAgentId: issues.assigneeAgentId,
        checkoutRunId: issues.checkoutRunId,
        executionRunId: issues.executionRunId,
      })
      .from(issues)
      .where(eq(issues.id, id))
      .then((rows) => rows[0] ?? null);

    if (!current) throw new NotFoundException('Issue not found');

    // Adopt in-progress checkout with no run lock
    if (
      current.assigneeAgentId === agentId &&
      current.status === 'in_progress' &&
      current.checkoutRunId == null &&
      (current.executionRunId == null || current.executionRunId === checkoutRunId) &&
      checkoutRunId
    ) {
      const adopted = await this.db
        .update(issues)
        .set({ checkoutRunId, executionRunId: checkoutRunId, updatedAt: new Date() })
        .where(
          and(
            eq(issues.id, id),
            eq(issues.status, 'in_progress'),
            eq(issues.assigneeAgentId, agentId),
            isNull(issues.checkoutRunId),
            or(isNull(issues.executionRunId), eq(issues.executionRunId, checkoutRunId)),
          ),
        )
        .returning()
        .then((rows) => rows[0] ?? null);
      if (adopted) return adopted as Issue;
    }

    // Adopt stale checkout run
    if (
      checkoutRunId &&
      current.assigneeAgentId === agentId &&
      current.status === 'in_progress' &&
      current.checkoutRunId &&
      current.checkoutRunId !== checkoutRunId
    ) {
      const adopted = await this.adoptStaleCheckoutRun(
        id, agentId, checkoutRunId, current.checkoutRunId,
      );
      if (adopted) {
        const row = await this.db.select().from(issues).where(eq(issues.id, id)).then((rows) => rows[0]!);
        return row as Issue;
      }
    }

    // Same run already owns — return idempotently
    if (
      current.assigneeAgentId === agentId &&
      current.status === 'in_progress' &&
      sameRunLock(current.checkoutRunId, checkoutRunId)
    ) {
      const row = await this.db.select().from(issues).where(eq(issues.id, id)).then((rows) => rows[0]!);
      return row as Issue;
    }

    throw new ConflictException({
      error: 'Issue checkout conflict',
      issueId: current.id,
      status: current.status,
      assigneeAgentId: current.assigneeAgentId,
      checkoutRunId: current.checkoutRunId,
      executionRunId: current.executionRunId,
    });
  }

  async release(
    id: string,
    actorAgentId?: string,
    actorRunId?: string | null,
  ): Promise<Issue | null> {
    const existing = await this.db
      .select()
      .from(issues)
      .where(eq(issues.id, id))
      .then((rows) => rows[0] ?? null);

    if (!existing) return null;
    if (actorAgentId && existing.assigneeAgentId && existing.assigneeAgentId !== actorAgentId) {
      throw new ConflictException('Only assignee can release issue');
    }
    if (
      actorAgentId &&
      existing.status === 'in_progress' &&
      existing.assigneeAgentId === actorAgentId &&
      existing.checkoutRunId &&
      !sameRunLock(existing.checkoutRunId, actorRunId ?? null)
    ) {
      throw new ConflictException({
        error: 'Only checkout run can release issue',
        issueId: existing.id,
        assigneeAgentId: existing.assigneeAgentId,
        checkoutRunId: existing.checkoutRunId,
        actorRunId: actorRunId ?? null,
      });
    }

    const updated = await this.db
      .update(issues)
      .set({
        status: 'todo',
        assigneeAgentId: null,
        checkoutRunId: null,
        updatedAt: new Date(),
      })
      .where(eq(issues.id, id))
      .returning()
      .then((rows) => rows[0] ?? null);

    return (updated as Issue) ?? null;
  }

  // --- Private helpers ---

  private async isTerminalOrMissingHeartbeatRun(runId: string): Promise<boolean> {
    const run = await this.db
      .select({ status: heartbeatRuns.status })
      .from(heartbeatRuns)
      .where(eq(heartbeatRuns.id, runId))
      .then((rows) => rows[0] ?? null);
    if (!run) return true;
    return TERMINAL_HEARTBEAT_RUN_STATUSES.has(run.status);
  }

  private async adoptStaleCheckoutRun(
    issueId: string,
    actorAgentId: string,
    actorRunId: string,
    expectedCheckoutRunId: string,
  ): Promise<boolean> {
    const stale = await this.isTerminalOrMissingHeartbeatRun(expectedCheckoutRunId);
    if (!stale) return false;

    const now = new Date();
    const adopted = await this.db
      .update(issues)
      .set({
        checkoutRunId: actorRunId,
        executionRunId: actorRunId,
        executionLockedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(issues.id, issueId),
          eq(issues.status, 'in_progress'),
          eq(issues.assigneeAgentId, actorAgentId),
          eq(issues.checkoutRunId, expectedCheckoutRunId),
        ),
      )
      .returning()
      .then((rows) => rows[0] ?? null);

    return adopted != null;
  }
}
