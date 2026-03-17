import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { activityLog, heartbeatRuns, issues } from '@paperclipai/db';

import { DATABASE } from './database.module.js';
import type { Db } from '@paperclipai/db';
import type { Activity } from '../../core/entities/activity.entity.js';
import type {
  IActivityRepository,
  ActivityFilters,
  RunSummary,
  IssueSummary,
} from '../../core/ports/activity.repository.js';

@Injectable()
export class DrizzleActivityRepository implements IActivityRepository {
  private readonly issueIdAsText = sql<string>`${issues.id}::text`;

  constructor(@Inject(DATABASE) private readonly db: Db) {}

  async list(filters: ActivityFilters): Promise<Activity[]> {
    const conditions = [eq(activityLog.companyId, filters.companyId)];

    if (filters.agentId) {
      conditions.push(eq(activityLog.agentId, filters.agentId));
    }
    if (filters.entityType) {
      conditions.push(eq(activityLog.entityType, filters.entityType));
    }
    if (filters.entityId) {
      conditions.push(eq(activityLog.entityId, filters.entityId));
    }

    const rows = await this.db
      .select({ activityLog })
      .from(activityLog)
      .leftJoin(
        issues,
        and(
          eq(activityLog.entityType, sql`'issue'`),
          eq(activityLog.entityId, this.issueIdAsText),
        ),
      )
      .where(
        and(
          ...conditions,
          or(
            sql`${activityLog.entityType} != 'issue'`,
            isNull(issues.hiddenAt),
          ),
        ),
      )
      .orderBy(desc(activityLog.createdAt));

    return rows.map((r) => r.activityLog as Activity);
  }

  async forIssue(issueId: string): Promise<Activity[]> {
    return this.db
      .select()
      .from(activityLog)
      .where(
        and(
          eq(activityLog.entityType, 'issue'),
          eq(activityLog.entityId, issueId),
        ),
      )
      .orderBy(desc(activityLog.createdAt)) as Promise<Activity[]>;
  }

  async runsForIssue(companyId: string, issueId: string): Promise<RunSummary[]> {
    return this.db
      .select({
        runId: heartbeatRuns.id,
        status: heartbeatRuns.status,
        agentId: heartbeatRuns.agentId,
        startedAt: heartbeatRuns.startedAt,
        finishedAt: heartbeatRuns.finishedAt,
        createdAt: heartbeatRuns.createdAt,
        invocationSource: heartbeatRuns.invocationSource,
        usageJson: heartbeatRuns.usageJson,
        resultJson: heartbeatRuns.resultJson,
      })
      .from(heartbeatRuns)
      .where(
        and(
          eq(heartbeatRuns.companyId, companyId),
          or(
            sql`${heartbeatRuns.contextSnapshot} ->> 'issueId' = ${issueId}`,
            sql`exists (
              select 1
              from ${activityLog}
              where ${activityLog.companyId} = ${companyId}
                and ${activityLog.entityType} = 'issue'
                and ${activityLog.entityId} = ${issueId}
                and ${activityLog.runId} = ${heartbeatRuns.id}
            )`,
          ),
        ),
      )
      .orderBy(desc(heartbeatRuns.createdAt)) as Promise<RunSummary[]>;
  }

  async issuesForRun(runId: string): Promise<IssueSummary[]> {
    const run = await this.db
      .select({
        companyId: heartbeatRuns.companyId,
        contextSnapshot: heartbeatRuns.contextSnapshot,
      })
      .from(heartbeatRuns)
      .where(eq(heartbeatRuns.id, runId))
      .then((rows) => rows[0] ?? null);

    if (!run) return [];

    const fromActivity = await this.db
      .selectDistinctOn([this.issueIdAsText], {
        issueId: issues.id,
        identifier: issues.identifier,
        title: issues.title,
        status: issues.status,
        priority: issues.priority,
      })
      .from(activityLog)
      .innerJoin(issues, eq(activityLog.entityId, this.issueIdAsText))
      .where(
        and(
          eq(activityLog.companyId, run.companyId),
          eq(activityLog.runId, runId),
          eq(activityLog.entityType, 'issue'),
          isNull(issues.hiddenAt),
        ),
      )
      .orderBy(this.issueIdAsText) as IssueSummary[];

    const context = run.contextSnapshot;
    const contextIssueId =
      context && typeof context === 'object' && typeof (context as Record<string, unknown>).issueId === 'string'
        ? ((context as Record<string, unknown>).issueId as string)
        : null;

    if (!contextIssueId) return fromActivity;
    if (fromActivity.some((issue) => issue.issueId === contextIssueId)) return fromActivity;

    const fromContext = await this.db
      .select({
        issueId: issues.id,
        identifier: issues.identifier,
        title: issues.title,
        status: issues.status,
        priority: issues.priority,
      })
      .from(issues)
      .where(
        and(
          eq(issues.companyId, run.companyId),
          eq(issues.id, contextIssueId),
          isNull(issues.hiddenAt),
        ),
      )
      .then((rows) => (rows[0] as IssueSummary) ?? null);

    if (!fromContext) return fromActivity;
    return [fromContext, ...fromActivity];
  }

  async create(data: Omit<Activity, 'id' | 'createdAt'>): Promise<Activity> {
    const rows = await this.db
      .insert(activityLog)
      .values(data)
      .returning();
    return rows[0] as Activity;
  }
}
