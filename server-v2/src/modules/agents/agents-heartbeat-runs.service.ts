import {
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Db } from '@paperclipai/db';
import { heartbeatService } from '@paperclipai/server/services/heartbeat';
import { logActivity } from '@paperclipai/server/services/activity-log';
import { redactEventPayload } from '@paperclipai/server/redaction';
import { redactCurrentUserValue } from '@paperclipai/server/log-redaction';

import { DATABASE } from '../../infrastructure/database/index.js';
import type { Actor } from '../../common/types/actor.types.js';

@Injectable()
export class AgentsHeartbeatRunsService {
  private readonly heartbeat: ReturnType<typeof heartbeatService>;

  constructor(@Inject(DATABASE) private readonly db: Db) {
    this.heartbeat = heartbeatService(this.db);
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
}
