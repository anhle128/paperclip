import {
  Inject,
  Injectable,
} from '@nestjs/common';
import { type Db, agents as agentsTable, companies } from '@paperclipai/db';
import { and, eq, inArray } from 'drizzle-orm';
import { agentService } from '@paperclipai/server/services/agents';
import { deriveAgentUrlKey } from '@paperclipai/shared/agent-url-key';
import type { InstanceSchedulerHeartbeatAgent } from '@paperclipai/shared';

import { DATABASE } from '../../infrastructure/database/index.js';
import type { Actor } from '../../common/types/actor.types.js';

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function parseBooleanLike(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (value === 1) return true;
    if (value === 0) return false;
    return null;
  }
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  return null;
}

function parseNumberLike(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function parseSchedulerHeartbeatPolicy(runtimeConfig: unknown) {
  const heartbeat = asRecord(asRecord(runtimeConfig)?.heartbeat) ?? {};
  return {
    enabled: parseBooleanLike(heartbeat.enabled) ?? true,
    intervalSec: Math.max(0, parseNumberLike(heartbeat.intervalSec) ?? 0),
  };
}

function toLeanOrgNode(node: Record<string, unknown>): Record<string, unknown> {
  const reports = Array.isArray(node.reports)
    ? (node.reports as Array<Record<string, unknown>>).map((report) => toLeanOrgNode(report))
    : [];
  return {
    id: String(node.id),
    name: String(node.name),
    role: String(node.role),
    status: String(node.status),
    reports,
  };
}

@Injectable()
export class AgentsOrgSchedulerService {
  private readonly agentSvc: ReturnType<typeof agentService>;

  constructor(@Inject(DATABASE) private readonly db: Db) {
    this.agentSvc = agentService(this.db);
  }

  /** GET /companies/:companyId/org */
  async getOrgChart(companyId: string): Promise<Record<string, unknown>[]> {
    const tree = await this.agentSvc.orgForCompany(companyId);
    return tree.map((node) => toLeanOrgNode(node as Record<string, unknown>));
  }

  /** GET /instance/scheduler-heartbeats */
  async getSchedulerHeartbeats(actor: Actor): Promise<InstanceSchedulerHeartbeatAgent[]> {
    const accessConditions = [];
    if (actor.source !== 'local_implicit' && !actor.isInstanceAdmin) {
      const allowedCompanyIds = actor.companyIds ?? [];
      if (allowedCompanyIds.length === 0) return [];
      accessConditions.push(inArray(agentsTable.companyId, allowedCompanyIds));
    }

    const rows = await this.db
      .select({
        id: agentsTable.id,
        companyId: agentsTable.companyId,
        agentName: agentsTable.name,
        role: agentsTable.role,
        title: agentsTable.title,
        status: agentsTable.status,
        adapterType: agentsTable.adapterType,
        runtimeConfig: agentsTable.runtimeConfig,
        lastHeartbeatAt: agentsTable.lastHeartbeatAt,
        companyName: companies.name,
        companyIssuePrefix: companies.issuePrefix,
      })
      .from(agentsTable)
      .innerJoin(companies, eq(agentsTable.companyId, companies.id))
      .where(accessConditions.length > 0 ? and(...accessConditions) : undefined)
      .orderBy(companies.name, agentsTable.name);

    return rows
      .map((row) => {
        const policy = parseSchedulerHeartbeatPolicy(row.runtimeConfig);
        const statusEligible =
          row.status !== 'paused' &&
          row.status !== 'terminated' &&
          row.status !== 'pending_approval';

        return {
          id: row.id,
          companyId: row.companyId,
          companyName: row.companyName,
          companyIssuePrefix: row.companyIssuePrefix,
          agentName: row.agentName,
          agentUrlKey: deriveAgentUrlKey(row.agentName, row.id),
          role: row.role as InstanceSchedulerHeartbeatAgent['role'],
          title: row.title,
          status: row.status as InstanceSchedulerHeartbeatAgent['status'],
          adapterType: row.adapterType,
          intervalSec: policy.intervalSec,
          heartbeatEnabled: policy.enabled,
          schedulerActive: statusEligible && policy.enabled && policy.intervalSec > 0,
          lastHeartbeatAt: row.lastHeartbeatAt,
        };
      })
      .filter((item) =>
        item.intervalSec > 0 &&
        item.status !== 'paused' &&
        item.status !== 'terminated' &&
        item.status !== 'pending_approval',
      )
      .sort((left, right) => {
        if (left.schedulerActive !== right.schedulerActive) {
          return left.schedulerActive ? -1 : 1;
        }
        const companyOrder = left.companyName.localeCompare(right.companyName);
        if (companyOrder !== 0) return companyOrder;
        return left.agentName.localeCompare(right.agentName);
      });
  }
}
