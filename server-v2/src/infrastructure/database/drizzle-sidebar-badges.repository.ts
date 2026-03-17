import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, not, sql } from 'drizzle-orm';
import type { Db } from '@paperclipai/db';
import { agents, approvals, heartbeatRuns, joinRequests } from '@paperclipai/db';

import { DATABASE } from './database.module.js';
import type { ISidebarBadgesRepository } from '../../core/ports/index.js';

const ACTIONABLE_APPROVAL_STATUSES = ['pending', 'revision_requested'];
const FAILED_HEARTBEAT_STATUSES = ['failed', 'timed_out'];

@Injectable()
export class DrizzleSidebarBadgesRepository implements ISidebarBadgesRepository {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  async getActionableApprovalCount(companyId: string): Promise<number> {
    return this.db
      .select({ count: sql<number>`count(*)` })
      .from(approvals)
      .where(
        and(
          eq(approvals.companyId, companyId),
          inArray(approvals.status, ACTIONABLE_APPROVAL_STATUSES),
        ),
      )
      .then((rows) => Number(rows[0]?.count ?? 0));
  }

  async getFailedRunCount(companyId: string): Promise<number> {
    const latestRunByAgent = await this.db
      .selectDistinctOn([heartbeatRuns.agentId], {
        runStatus: heartbeatRuns.status,
      })
      .from(heartbeatRuns)
      .innerJoin(agents, eq(heartbeatRuns.agentId, agents.id))
      .where(
        and(
          eq(heartbeatRuns.companyId, companyId),
          eq(agents.companyId, companyId),
          not(eq(agents.status, 'terminated')),
        ),
      )
      .orderBy(heartbeatRuns.agentId, desc(heartbeatRuns.createdAt));

    return latestRunByAgent.filter((row) =>
      FAILED_HEARTBEAT_STATUSES.includes(row.runStatus),
    ).length;
  }

  async getPendingJoinRequestCount(companyId: string): Promise<number> {
    return this.db
      .select({ count: sql<number>`count(*)` })
      .from(joinRequests)
      .where(
        and(
          eq(joinRequests.companyId, companyId),
          eq(joinRequests.status, 'pending_approval'),
        ),
      )
      .then((rows) => Number(rows[0]?.count ?? 0));
  }
}
