import {
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type Db, agents as agentsTable, heartbeatRuns } from '@paperclipai/db';
import { and, desc, eq, inArray, not, sql } from 'drizzle-orm';
import { heartbeatService } from '@paperclipai/server/services/heartbeat';
import { agentService } from '@paperclipai/server/services/agents';
import { issueService } from '@paperclipai/server/services/issues';
import { logActivity } from '@paperclipai/server/services/activity-log';
import { redactEventPayload } from '@paperclipai/server/redaction';
import { redactCurrentUserValue } from '@paperclipai/server/log-redaction';

import { DATABASE } from '../../infrastructure/database/index.js';
import type { Actor } from '../../common/types/actor.types.js';

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

@Injectable()
export class AgentsHeartbeatRunsService {
  private readonly heartbeat: ReturnType<typeof heartbeatService>;
  private readonly issueSvc: ReturnType<typeof issueService>;
  private readonly agentSvc: ReturnType<typeof agentService>;

  constructor(@Inject(DATABASE) private readonly db: Db) {
    this.heartbeat = heartbeatService(this.db);
    this.issueSvc = issueService(this.db);
    this.agentSvc = agentService(this.db);
  }

  /** GET /companies/:companyId/heartbeat-runs */
  async listCompanyRuns(companyId: string, agentId?: string, limitParam?: string) {
    const limit = limitParam
      ? Math.max(1, Math.min(1000, parseInt(limitParam, 10) || 200))
      : undefined;
    return this.heartbeat.list(companyId, agentId, limit);
  }

  /** GET /heartbeat-runs/:runId */
  async getRun(runId: string) {
    const run = await this.heartbeat.getRun(runId);
    if (!run) throw new NotFoundException('Heartbeat run not found');
    return { run, redacted: redactCurrentUserValue(run) };
  }

  /** POST /heartbeat-runs/:runId/cancel */
  async cancelRun(runId: string, actor: Actor) {
    const run = await this.heartbeat.cancelRun(runId);

    if (run) {
      await logActivity(this.db, {
        companyId: run.companyId,
        actorType: 'user',
        actorId: actor.userId ?? 'board',
        action: 'heartbeat.cancelled',
        entityType: 'heartbeat_run',
        entityId: run.id,
        details: { agentId: run.agentId },
      });
    }

    return run;
  }

  /** GET /heartbeat-runs/:runId/events */
  async listRunEvents(runId: string, afterSeqParam?: string, limitParam?: string) {
    const run = await this.heartbeat.getRun(runId);
    if (!run) throw new NotFoundException('Heartbeat run not found');

    const afterSeq = Number(afterSeqParam ?? 0);
    const limit = Number(limitParam ?? 200);
    const events = await this.heartbeat.listEvents(
      runId,
      Number.isFinite(afterSeq) ? afterSeq : 0,
      Number.isFinite(limit) ? limit : 200,
    );

    return {
      companyId: run.companyId,
      events: events.map((event: Record<string, unknown>) =>
        redactCurrentUserValue({
          ...event,
          payload: redactEventPayload(event.payload as Record<string, unknown> | null),
        }),
      ),
    };
  }

  /** GET /heartbeat-runs/:runId/log */
  async readRunLog(runId: string, offsetParam?: string, limitBytesParam?: string) {
    const run = await this.heartbeat.getRun(runId);
    if (!run) throw new NotFoundException('Heartbeat run not found');

    const offset = Number(offsetParam ?? 0);
    const limitBytes = Number(limitBytesParam ?? 256000);

    return {
      companyId: run.companyId,
      result: await this.heartbeat.readLog(runId, {
        offset: Number.isFinite(offset) ? offset : 0,
        limitBytes: Number.isFinite(limitBytes) ? limitBytes : 256000,
      }),
    };
  }

  /** GET /companies/:companyId/live-runs */
  async listLiveRuns(companyId: string, minCountParam?: string) {
    const minCount = minCountParam ? Math.max(0, Math.min(20, parseInt(minCountParam, 10) || 0)) : 0;

    const columns = {
      id: heartbeatRuns.id,
      status: heartbeatRuns.status,
      invocationSource: heartbeatRuns.invocationSource,
      triggerDetail: heartbeatRuns.triggerDetail,
      startedAt: heartbeatRuns.startedAt,
      finishedAt: heartbeatRuns.finishedAt,
      createdAt: heartbeatRuns.createdAt,
      agentId: heartbeatRuns.agentId,
      agentName: agentsTable.name,
      adapterType: agentsTable.adapterType,
      issueId: sql<string | null>`${heartbeatRuns.contextSnapshot} ->> 'issueId'`.as('issueId'),
    };

    const liveRuns = await this.db
      .select(columns)
      .from(heartbeatRuns)
      .innerJoin(agentsTable, eq(heartbeatRuns.agentId, agentsTable.id))
      .where(and(eq(heartbeatRuns.companyId, companyId), inArray(heartbeatRuns.status, ['queued', 'running'])))
      .orderBy(desc(heartbeatRuns.createdAt));

    if (minCount > 0 && liveRuns.length < minCount) {
      const activeIds = liveRuns.map((r) => r.id);
      const recentRuns = await this.db
        .select(columns)
        .from(heartbeatRuns)
        .innerJoin(agentsTable, eq(heartbeatRuns.agentId, agentsTable.id))
        .where(
          and(
            eq(heartbeatRuns.companyId, companyId),
            not(inArray(heartbeatRuns.status, ['queued', 'running'])),
            ...(activeIds.length > 0 ? [not(inArray(heartbeatRuns.id, activeIds))] : []),
          ),
        )
        .orderBy(desc(heartbeatRuns.createdAt))
        .limit(minCount - liveRuns.length);

      return [...liveRuns, ...recentRuns];
    }

    return liveRuns;
  }

  /** GET /issues/:issueId/live-runs — resolves issue by id or identifier */
  async listIssueLiveRuns(rawId: string) {
    const issue = await this.resolveIssue(rawId);

    const liveRuns = await this.db
      .select({
        id: heartbeatRuns.id,
        status: heartbeatRuns.status,
        invocationSource: heartbeatRuns.invocationSource,
        triggerDetail: heartbeatRuns.triggerDetail,
        startedAt: heartbeatRuns.startedAt,
        finishedAt: heartbeatRuns.finishedAt,
        createdAt: heartbeatRuns.createdAt,
        agentId: heartbeatRuns.agentId,
        agentName: agentsTable.name,
        adapterType: agentsTable.adapterType,
      })
      .from(heartbeatRuns)
      .innerJoin(agentsTable, eq(heartbeatRuns.agentId, agentsTable.id))
      .where(
        and(
          eq(heartbeatRuns.companyId, issue.companyId),
          inArray(heartbeatRuns.status, ['queued', 'running']),
          sql`${heartbeatRuns.contextSnapshot} ->> 'issueId' = ${issue.id}`,
        ),
      )
      .orderBy(desc(heartbeatRuns.createdAt));

    return { companyId: issue.companyId, runs: liveRuns };
  }

  /** GET /issues/:issueId/active-run */
  async getActiveRun(rawId: string) {
    const issue = await this.resolveIssue(rawId);

    let run = issue.executionRunId ? await this.heartbeat.getRun(issue.executionRunId) : null;
    if (run && run.status !== 'queued' && run.status !== 'running') {
      run = null;
    }

    if (!run && issue.assigneeAgentId && issue.status === 'in_progress') {
      const candidateRun = await this.heartbeat.getActiveRunForAgent(issue.assigneeAgentId);
      const candidateContext = asRecord(candidateRun?.contextSnapshot);
      const candidateIssueId = asNonEmptyString(candidateContext?.issueId);
      if (candidateRun && candidateIssueId === issue.id) {
        run = candidateRun;
      }
    }

    if (!run) return { companyId: issue.companyId, result: null };

    const agent = await this.agentSvc.getById(run.agentId);
    if (!agent) return { companyId: issue.companyId, result: null };

    return {
      companyId: issue.companyId,
      result: {
        ...redactCurrentUserValue(run),
        agentId: agent.id,
        agentName: agent.name,
        adapterType: agent.adapterType,
      },
    };
  }

  /** Resolve issue id or identifier to full issue record */
  private async resolveIssue(rawId: string) {
    const isIdentifier = /^[A-Z]+-\d+$/i.test(rawId);
    const issue = isIdentifier
      ? await this.issueSvc.getByIdentifier(rawId)
      : await this.issueSvc.getById(rawId);
    if (!issue) throw new NotFoundException('Issue not found');
    return issue;
  }
}
