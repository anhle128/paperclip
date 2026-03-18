import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, sql } from 'drizzle-orm';

import { issueComments, issues, agents, type Db } from '@paperclipai/db';
import { DATABASE } from '../../infrastructure/database/index.js';
import { logActivity } from '@paperclipai/server/services/activity-log';
import { heartbeatService } from '@paperclipai/server/services/heartbeat';
import { redactCurrentUserText } from '@paperclipai/server/log-redaction';
import type { Actor } from '../../common/types/actor.types.js';
import type { AddIssueCommentDto } from './dto/add-issue-comment.dto.js';

const MAX_COMMENT_LIMIT = 500;

function redactComment<T extends { body: string }>(comment: T): T {
  return { ...comment, body: redactCurrentUserText(comment.body) };
}

function getActorInfo(actor: Actor) {
  return {
    actorType: actor.type === 'agent' ? ('agent' as const) : ('user' as const),
    actorId: actor.type === 'agent' ? (actor.agentId ?? 'unknown') : (actor.userId ?? 'board'),
    agentId: actor.agentId ?? null,
    runId: actor.runId ?? null,
  };
}

@Injectable()
export class IssuesCommentsService {
  private readonly heartbeat: ReturnType<typeof heartbeatService>;

  constructor(@Inject(DATABASE) private readonly db: Db) {
    this.heartbeat = heartbeatService(this.db);
  }

  async listComments(
    issueId: string,
    opts?: { afterCommentId?: string | null; order?: 'asc' | 'desc'; limit?: number | null },
  ) {
    const order = opts?.order === 'asc' ? 'asc' : 'desc';
    const afterCommentId = opts?.afterCommentId?.trim() || null;
    const limit =
      opts?.limit && opts.limit > 0 ? Math.min(Math.floor(opts.limit), MAX_COMMENT_LIMIT) : null;

    const conditions = [eq(issueComments.issueId, issueId)];
    if (afterCommentId) {
      const anchorRows = await this.db
        .select({ id: issueComments.id, createdAt: issueComments.createdAt })
        .from(issueComments)
        .where(and(eq(issueComments.issueId, issueId), eq(issueComments.id, afterCommentId)));
      const anchor = anchorRows[0] ?? null;
      if (!anchor) return [];
      conditions.push(
        order === 'asc'
          ? sql<boolean>`(
              ${issueComments.createdAt} > ${anchor.createdAt}
              OR (${issueComments.createdAt} = ${anchor.createdAt} AND ${issueComments.id} > ${anchor.id})
            )`
          : sql<boolean>`(
              ${issueComments.createdAt} < ${anchor.createdAt}
              OR (${issueComments.createdAt} = ${anchor.createdAt} AND ${issueComments.id} < ${anchor.id})
            )`,
      );
    }

    const query = this.db
      .select()
      .from(issueComments)
      .where(and(...conditions))
      .orderBy(
        order === 'asc' ? asc(issueComments.createdAt) : desc(issueComments.createdAt),
        order === 'asc' ? asc(issueComments.id) : desc(issueComments.id),
      );

    const rows = limit ? await query.limit(limit) : await query;
    return rows.map(redactComment);
  }

  async getComment(commentId: string) {
    const rows = await this.db
      .select()
      .from(issueComments)
      .where(eq(issueComments.id, commentId));
    const comment = rows[0] ?? null;
    return comment ? redactComment(comment) : null;
  }

  async addComment(
    issueId: string,
    dto: AddIssueCommentDto,
    actor: Actor,
    issue: { id: string; companyId: string; status: string; assigneeAgentId: string | null; identifier: string | null; title: string; executionRunId: string | null },
  ) {
    const actorInfo = getActorInfo(actor);
    const reopenRequested = dto.reopen === true;
    const interruptRequested = dto.interrupt === true;
    const isClosed = issue.status === 'done' || issue.status === 'cancelled';
    let reopened = false;
    let reopenFromStatus: string | null = null;
    let interruptedRunId: string | null = null;
    let currentIssue = issue;

    // Reopen if requested and issue is closed
    if (reopenRequested && isClosed) {
      const [updated] = await this.db
        .update(issues)
        .set({ status: 'todo', updatedAt: new Date() })
        .where(eq(issues.id, issueId))
        .returning();
      if (!updated) throw new NotFoundException('Issue not found');
      reopened = true;
      reopenFromStatus = issue.status;
      currentIssue = { ...issue, status: 'todo' };

      await logActivity(this.db, {
        companyId: currentIssue.companyId,
        actorType: actorInfo.actorType,
        actorId: actorInfo.actorId,
        agentId: actorInfo.agentId,
        runId: actorInfo.runId,
        action: 'issue.updated',
        entityType: 'issue',
        entityId: currentIssue.id,
        details: {
          status: 'todo',
          reopened: true,
          reopenedFrom: reopenFromStatus,
          source: 'comment',
          identifier: currentIssue.identifier,
        },
      });
    }

    // Interrupt active run if requested (board-only)
    if (interruptRequested) {
      if (actor.type !== 'board') {
        throw new ForbiddenException('Only board users can interrupt active runs from issue comments');
      }

      let runToInterrupt = currentIssue.executionRunId
        ? await this.heartbeat.getRun(currentIssue.executionRunId)
        : null;

      if (
        (!runToInterrupt || runToInterrupt.status !== 'running') &&
        currentIssue.assigneeAgentId
      ) {
        const activeRun = await this.heartbeat.getActiveRunForAgent(currentIssue.assigneeAgentId);
        const activeIssueId =
          activeRun &&
          activeRun.contextSnapshot &&
          typeof activeRun.contextSnapshot === 'object' &&
          typeof (activeRun.contextSnapshot as Record<string, unknown>).issueId === 'string'
            ? ((activeRun.contextSnapshot as Record<string, unknown>).issueId as string)
            : null;
        if (activeRun && activeRun.status === 'running' && activeIssueId === currentIssue.id) {
          runToInterrupt = activeRun;
        }
      }

      if (runToInterrupt && runToInterrupt.status === 'running') {
        const cancelled = await this.heartbeat.cancelRun(runToInterrupt.id);
        if (cancelled) {
          interruptedRunId = cancelled.id;
          await logActivity(this.db, {
            companyId: cancelled.companyId,
            actorType: actorInfo.actorType,
            actorId: actorInfo.actorId,
            agentId: actorInfo.agentId,
            runId: actorInfo.runId,
            action: 'heartbeat.cancelled',
            entityType: 'heartbeat_run',
            entityId: cancelled.id,
            details: { agentId: cancelled.agentId, source: 'issue_comment_interrupt', issueId: currentIssue.id },
          });
        }
      }
    }

    // Insert comment
    const redactedBody = redactCurrentUserText(dto.body);
    const [comment] = await this.db
      .insert(issueComments)
      .values({
        companyId: issue.companyId,
        issueId,
        authorAgentId: actorInfo.agentId ?? null,
        authorUserId: actorInfo.actorType === 'user' ? actorInfo.actorId : null,
        body: redactedBody,
      })
      .returning();

    // Update issue's updatedAt
    await this.db.update(issues).set({ updatedAt: new Date() }).where(eq(issues.id, issueId));

    // Log comment activity
    await logActivity(this.db, {
      companyId: currentIssue.companyId,
      actorType: actorInfo.actorType,
      actorId: actorInfo.actorId,
      agentId: actorInfo.agentId,
      runId: actorInfo.runId,
      action: 'issue.comment_added',
      entityType: 'issue',
      entityId: currentIssue.id,
      details: {
        commentId: comment.id,
        bodySnippet: comment.body.slice(0, 120),
        identifier: currentIssue.identifier,
        issueTitle: currentIssue.title,
        ...(reopened ? { reopened: true, reopenedFrom: reopenFromStatus, source: 'comment' } : {}),
        ...(interruptedRunId ? { interruptedRunId } : {}),
      },
    });

    // Fire-and-forget wakeups
    this.enqueueWakeups(currentIssue, comment, actorInfo, reopened, reopenFromStatus, interruptedRunId, isClosed);

    return redactComment(comment);
  }

  /** Merge all wakeups from this comment into one enqueue per agent */
  private enqueueWakeups(
    issue: { id: string; companyId: string; assigneeAgentId: string | null },
    comment: { id: string; body: string },
    actorInfo: ReturnType<typeof getActorInfo>,
    reopened: boolean,
    reopenFromStatus: string | null,
    interruptedRunId: string | null,
    isClosed: boolean,
  ) {
    void (async () => {
      const wakeups = new Map<string, Parameters<typeof this.heartbeat.wakeup>[1]>();
      const assigneeId = issue.assigneeAgentId;
      const actorIsAgent = actorInfo.actorType === 'agent';
      const selfComment = actorIsAgent && actorInfo.actorId === assigneeId;
      const skipWake = selfComment || isClosed;

      if (assigneeId && (reopened || !skipWake)) {
        if (reopened) {
          wakeups.set(assigneeId, {
            source: 'automation',
            triggerDetail: 'system',
            reason: 'issue_reopened_via_comment',
            payload: {
              issueId: issue.id, commentId: comment.id,
              reopenedFrom: reopenFromStatus, mutation: 'comment',
              ...(interruptedRunId ? { interruptedRunId } : {}),
            },
            requestedByActorType: actorInfo.actorType,
            requestedByActorId: actorInfo.actorId,
            contextSnapshot: {
              issueId: issue.id, taskId: issue.id, commentId: comment.id,
              source: 'issue.comment.reopen', wakeReason: 'issue_reopened_via_comment',
              reopenedFrom: reopenFromStatus,
              ...(interruptedRunId ? { interruptedRunId } : {}),
            },
          });
        } else {
          wakeups.set(assigneeId, {
            source: 'automation',
            triggerDetail: 'system',
            reason: 'issue_commented',
            payload: {
              issueId: issue.id, commentId: comment.id, mutation: 'comment',
              ...(interruptedRunId ? { interruptedRunId } : {}),
            },
            requestedByActorType: actorInfo.actorType,
            requestedByActorId: actorInfo.actorId,
            contextSnapshot: {
              issueId: issue.id, taskId: issue.id, commentId: comment.id,
              source: 'issue.comment', wakeReason: 'issue_commented',
              ...(interruptedRunId ? { interruptedRunId } : {}),
            },
          });
        }
      }

      // Resolve @-mentions
      let mentionedIds: string[] = [];
      try {
        mentionedIds = await this.findMentionedAgents(issue.companyId, comment.body);
      } catch { /* swallow */ }

      for (const mentionedId of mentionedIds) {
        if (wakeups.has(mentionedId)) continue;
        if (actorIsAgent && actorInfo.actorId === mentionedId) continue;
        wakeups.set(mentionedId, {
          source: 'automation',
          triggerDetail: 'system',
          reason: 'issue_comment_mentioned',
          payload: { issueId: issue.id, commentId: comment.id },
          requestedByActorType: actorInfo.actorType,
          requestedByActorId: actorInfo.actorId,
          contextSnapshot: {
            issueId: issue.id, taskId: issue.id, commentId: comment.id,
            wakeCommentId: comment.id, wakeReason: 'issue_comment_mentioned',
            source: 'comment.mention',
          },
        });
      }

      for (const [agentId, wakeup] of wakeups.entries()) {
        this.heartbeat.wakeup(agentId, wakeup).catch(() => {});
      }
    })();
  }

  private async findMentionedAgents(companyId: string, body: string): Promise<string[]> {
    const re = /\B@([^\s@,!?.]+)/g;
    const tokens = new Set<string>();
    let m: RegExpExecArray | null;
    while ((m = re.exec(body)) !== null) tokens.add(m[1].toLowerCase());
    if (tokens.size === 0) return [];
    const rows = await this.db.select({ id: agents.id, name: agents.name })
      .from(agents).where(eq(agents.companyId, companyId));
    return rows.filter((a: { id: string; name: string }) => tokens.has(a.name.toLowerCase())).map((a: { id: string; name: string }) => a.id);
  }
}
