import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { asc, desc, eq, isNull, and, sql } from 'drizzle-orm';

import {
  issues,
  issueComments,
  issueReadStates,
  goals,
  projects,
  type Db,
} from '@paperclipai/db';
import { DATABASE } from '../../infrastructure/database/index.js';
import { logActivity } from '@paperclipai/server/services/activity-log';
import { redactCurrentUserText } from '@paperclipai/server/log-redaction';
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
export class IssuesExtrasService {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  /** Build heartbeat context for an issue (ancestors, project, goal, comment cursor, wake comment). */
  async getHeartbeatContext(
    issue: { id: string; companyId: string; projectId: string | null; goalId: string | null; parentId: string | null;
      identifier: string | null; title: string; description: string | null; status: string; priority: string;
      assigneeAgentId: string | null; assigneeUserId: string | null; updatedAt: Date | null },
    wakeCommentId: string | null,
  ) {
    const [ancestorRows, project, goal, commentCursor, wakeComment] = await Promise.all([
      this.getAncestors(issue.id, issue.parentId),
      issue.projectId ? this.getProject(issue.projectId) : null,
      issue.goalId
        ? this.getGoal(issue.goalId)
        : !issue.projectId
          ? this.getDefaultCompanyGoal(issue.companyId)
          : null,
      this.getCommentCursor(issue.id),
      wakeCommentId ? this.getComment(wakeCommentId) : null,
    ]);

    return {
      issue: {
        id: issue.id,
        identifier: issue.identifier,
        title: issue.title,
        description: issue.description,
        status: issue.status,
        priority: issue.priority,
        projectId: issue.projectId,
        goalId: goal?.id ?? issue.goalId,
        parentId: issue.parentId,
        assigneeAgentId: issue.assigneeAgentId,
        assigneeUserId: issue.assigneeUserId,
        updatedAt: issue.updatedAt,
      },
      ancestors: ancestorRows.map((a) => ({
        id: a.id,
        identifier: a.identifier,
        title: a.title,
        status: a.status,
        priority: a.priority,
      })),
      project: project
        ? { id: project.id, name: project.name, status: project.status, targetDate: project.targetDate }
        : null,
      goal: goal
        ? { id: goal.id, title: goal.title, status: goal.status, level: goal.level, parentId: goal.parentId }
        : null,
      commentCursor,
      wakeComment: wakeComment && wakeComment.issueId === issue.id ? wakeComment : null,
    };
  }

  /** Mark an issue as read by a user. Board-only, requires userId. */
  async markRead(
    issue: { id: string; companyId: string },
    actor: Actor,
  ) {
    if (actor.type !== 'board') throw new ForbiddenException('Board authentication required');
    if (!actor.userId) throw new ForbiddenException('Board user context required');

    const now = new Date();
    const rows = await this.db
      .insert(issueReadStates)
      .values({
        companyId: issue.companyId,
        issueId: issue.id,
        userId: actor.userId,
        lastReadAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [issueReadStates.companyId, issueReadStates.issueId, issueReadStates.userId],
        set: { lastReadAt: now, updatedAt: now },
      })
      .returning();
    const readState = rows[0];

    const actorInfo = getActorInfo(actor);
    await logActivity(this.db, {
      companyId: issue.companyId,
      actorType: actorInfo.actorType,
      actorId: actorInfo.actorId,
      agentId: actorInfo.agentId,
      runId: actorInfo.runId,
      action: 'issue.read_marked',
      entityType: 'issue',
      entityId: issue.id,
      details: { userId: actor.userId, lastReadAt: readState.lastReadAt },
    });

    return readState;
  }

  /** Walk parent chain to collect ancestors (max 50). */
  private async getAncestors(issueId: string, parentId: string | null) {
    const raw: Array<{ id: string; identifier: string | null; title: string; status: string; priority: string; parentId: string | null }> = [];
    const visited = new Set<string>([issueId]);
    let currentId = parentId;

    while (currentId && !visited.has(currentId) && raw.length < 50) {
      visited.add(currentId);
      const rows = await this.db
        .select({
          id: issues.id,
          identifier: issues.identifier,
          title: issues.title,
          status: issues.status,
          priority: issues.priority,
          parentId: issues.parentId,
        })
        .from(issues)
        .where(eq(issues.id, currentId));
      const parent = rows[0] ?? null;
      if (!parent) break;
      raw.push(parent);
      currentId = parent.parentId;
    }

    return raw;
  }

  private async getProject(projectId: string) {
    const rows = await this.db
      .select({ id: projects.id, name: projects.name, status: projects.status, targetDate: projects.targetDate })
      .from(projects)
      .where(eq(projects.id, projectId));
    return rows[0] ?? null;
  }

  private async getGoal(goalId: string) {
    const rows = await this.db
      .select({ id: goals.id, title: goals.title, status: goals.status, level: goals.level, parentId: goals.parentId })
      .from(goals)
      .where(eq(goals.id, goalId));
    return rows[0] ?? null;
  }

  private async getDefaultCompanyGoal(companyId: string) {
    // Active root goal first
    const activeRows = await this.db
      .select({ id: goals.id, title: goals.title, status: goals.status, level: goals.level, parentId: goals.parentId })
      .from(goals)
      .where(and(eq(goals.companyId, companyId), eq(goals.level, 'company'), eq(goals.status, 'active'), isNull(goals.parentId)))
      .orderBy(asc(goals.createdAt))
      .limit(1);
    if (activeRows[0]) return activeRows[0];

    // Fallback: any root goal
    const fallbackRows = await this.db
      .select({ id: goals.id, title: goals.title, status: goals.status, level: goals.level, parentId: goals.parentId })
      .from(goals)
      .where(and(eq(goals.companyId, companyId), eq(goals.level, 'company'), isNull(goals.parentId)))
      .orderBy(asc(goals.createdAt))
      .limit(1);
    return fallbackRows[0] ?? null;
  }

  private async getCommentCursor(issueId: string) {
    const [latestRows, countRows] = await Promise.all([
      this.db
        .select({ latestCommentId: issueComments.id, latestCommentAt: issueComments.createdAt })
        .from(issueComments)
        .where(eq(issueComments.issueId, issueId))
        .orderBy(desc(issueComments.createdAt), desc(issueComments.id))
        .limit(1),
      this.db
        .select({ totalComments: sql<number>`count(*)::int` })
        .from(issueComments)
        .where(eq(issueComments.issueId, issueId)),
    ]);
    const latest = latestRows[0] ?? null;
    const countRow = countRows[0] ?? null;

    return {
      totalComments: Number(countRow?.totalComments ?? 0),
      latestCommentId: latest?.latestCommentId ?? null,
      latestCommentAt: latest?.latestCommentAt ?? null,
    };
  }

  private async getComment(commentId: string) {
    const rows = await this.db.select().from(issueComments).where(eq(issueComments.id, commentId));
    const comment = rows[0] ?? null;
    if (!comment) return null;
    return { ...comment, body: redactCurrentUserText(comment.body) };
  }
}
