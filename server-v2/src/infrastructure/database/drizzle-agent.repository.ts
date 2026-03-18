import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { and, eq, ne, gte, lt, inArray, desc, sql } from 'drizzle-orm';
import type { Db } from '@paperclipai/db';
import {
  agents,
  agentConfigRevisions,
  agentApiKeys,
  agentRuntimeState,
  agentTaskSessions,
  agentWakeupRequests,
  heartbeatRunEvents,
  heartbeatRuns,
  costEvents,
} from '@paperclipai/db';
import { isUuidLike, normalizeAgentUrlKey } from '@paperclipai/shared';

import { DATABASE } from './database.module.js';
import type {
  IAgentRepository,
  AgentWithUrlKey,
  ChainOfCommandEntry,
  ResolveByReferenceResult,
} from '../../core/ports/agent.repository.js';
import type { Agent } from '../../core/entities/agent.entity.js';

/** Normalize raw permissions based on role defaults */
function normalizePermissions(permissions: unknown, role: string): Record<string, unknown> & { canCreateAgents: boolean } {
  const defaults = { canCreateAgents: role === 'ceo' };
  if (typeof permissions !== 'object' || permissions === null || Array.isArray(permissions)) {
    return defaults;
  }
  const record = permissions as Record<string, unknown>;
  return {
    canCreateAgents: typeof record.canCreateAgents === 'boolean' ? record.canCreateAgents : defaults.canCreateAgents,
  };
}

/** Add urlKey and normalize permissions on a raw DB row */
function normalizeAgentRow(row: typeof agents.$inferSelect): AgentWithUrlKey {
  return {
    ...row,
    urlKey: normalizeAgentUrlKey(row.name) ?? row.id,
    permissions: normalizePermissions(row.permissions, row.role),
  } as AgentWithUrlKey;
}

/** Deduplicate agent name if shortname collision exists */
function deduplicateAgentName(
  candidateName: string,
  existingAgents: { id: string; name: string; status: string }[],
): string {
  const candidateShortname = normalizeAgentUrlKey(candidateName);
  if (!candidateShortname) return candidateName;

  const hasCollision = existingAgents.some(
    (a) => a.status !== 'terminated' && normalizeAgentUrlKey(a.name) === candidateShortname,
  );
  if (!hasCollision) return candidateName;

  for (let i = 2; i <= 100; i++) {
    const suffixed = `${candidateName} ${i}`;
    const suffixedKey = normalizeAgentUrlKey(suffixed);
    const collision = existingAgents.some(
      (a) => a.status !== 'terminated' && normalizeAgentUrlKey(a.name) === suffixedKey,
    );
    if (!collision) return suffixed;
  }
  return `${candidateName} ${Date.now()}`;
}

const CONFIG_REVISION_FIELDS = [
  'name', 'role', 'title', 'reportsTo', 'capabilities',
  'adapterType', 'adapterConfig', 'runtimeConfig', 'budgetMonthlyCents', 'metadata',
] as const;

@Injectable()
export class DrizzleAgentRepository implements IAgentRepository {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  private currentUtcMonthWindow(now = new Date()) {
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();
    return {
      start: new Date(Date.UTC(year, month, 1, 0, 0, 0, 0)),
      end: new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0)),
    };
  }

  private async hydrateAgentSpend<T extends { id: string; companyId: string }>(rows: T[]): Promise<T[]> {
    const agentIds = rows.map((r) => r.id);
    const companyId = rows[0]?.companyId;
    if (!companyId || agentIds.length === 0) return rows;

    const { start, end } = this.currentUtcMonthWindow();
    const spendRows = await this.db
      .select({
        agentId: costEvents.agentId,
        spentMonthlyCents: sql<number>`coalesce(sum(${costEvents.costCents}), 0)::int`,
      })
      .from(costEvents)
      .where(and(
        eq(costEvents.companyId, companyId),
        inArray(costEvents.agentId, agentIds),
        gte(costEvents.occurredAt, start),
        lt(costEvents.occurredAt, end),
      ))
      .groupBy(costEvents.agentId);

    const spendMap = new Map(spendRows.map((r) => [r.agentId, Number(r.spentMonthlyCents ?? 0)]));
    return rows.map((r) => ({ ...r, spentMonthlyCents: spendMap.get(r.id) ?? 0 }));
  }

  async findByCompany(companyId: string, options?: { includeTerminated?: boolean }): Promise<AgentWithUrlKey[]> {
    const conditions = [eq(agents.companyId, companyId)];
    if (!options?.includeTerminated) {
      conditions.push(ne(agents.status, 'terminated'));
    }
    const rows = await this.db.select().from(agents).where(and(...conditions));
    const hydrated = await this.hydrateAgentSpend(rows);
    return hydrated.map(normalizeAgentRow);
  }

  async findById(id: string): Promise<AgentWithUrlKey | null> {
    const row = await this.db.select().from(agents).where(eq(agents.id, id)).then((r) => r[0] ?? null);
    if (!row) return null;
    const [hydrated] = await this.hydrateAgentSpend([row]);
    return normalizeAgentRow(hydrated);
  }

  async create(companyId: string, data: Partial<Agent>): Promise<AgentWithUrlKey> {
    // Validate manager exists if reportsTo is specified
    if (data.reportsTo) {
      const manager = await this.findById(data.reportsTo);
      if (!manager) throw new Error('Manager not found');
      if (manager.companyId !== companyId) throw new Error('Manager must belong to same company');
    }

    // Deduplicate name
    const existingAgents = await this.getShortnameRows(companyId);
    const uniqueName = deduplicateAgentName(data.name ?? 'Agent', existingAgents);

    const role = (data.role as string) ?? 'general';
    const normalizedPerms = normalizePermissions(data.permissions, role);

    const created = await this.db
      .insert(agents)
      .values({
        ...data,
        name: uniqueName,
        companyId,
        role,
        permissions: normalizedPerms,
        status: data.status ?? 'idle',
        spentMonthlyCents: 0,
      } as typeof agents.$inferInsert)
      .returning()
      .then((r) => r[0]);

    return normalizeAgentRow(created);
  }

  async update(
    id: string,
    data: Partial<Agent>,
    options?: { recordRevision?: { createdByAgentId?: string | null; createdByUserId?: string | null; source?: string } },
  ): Promise<AgentWithUrlKey | null> {
    const existing = await this.findById(id);
    if (!existing) return null;

    // Status transition checks
    if (existing.status === 'terminated' && data.status && data.status !== 'terminated') {
      throw new Error('Terminated agents cannot be resumed');
    }
    if (existing.status === 'pending_approval' && data.status && data.status !== 'pending_approval' && data.status !== 'terminated') {
      throw new Error('Pending approval agents cannot be activated directly');
    }

    // Validate reportsTo if changed
    if (data.reportsTo !== undefined && data.reportsTo) {
      const manager = await this.findById(data.reportsTo);
      if (!manager) throw new Error('Manager not found');
      if (manager.companyId !== existing.companyId) throw new Error('Manager must belong to same company');
      await this.assertNoCycle(id, data.reportsTo);
    }

    // Check shortname availability if name changed
    if (data.name !== undefined) {
      const previousKey = normalizeAgentUrlKey(existing.name);
      const nextKey = normalizeAgentUrlKey(data.name);
      if (previousKey !== nextKey) {
        await this.assertShortnameAvailable(existing.companyId, data.name, id);
      }
    }

    // Normalize permissions if provided
    const normalizedPatch = { ...data } as Record<string, unknown>;
    if (data.permissions !== undefined) {
      const role = (data.role ?? existing.role) as string;
      normalizedPatch.permissions = normalizePermissions(data.permissions, role);
    }

    // Record config revision if needed
    const shouldRecord = Boolean(options?.recordRevision) && CONFIG_REVISION_FIELDS.some((f) => f in normalizedPatch);
    const beforeSnapshot = shouldRecord ? this.buildConfigSnapshot(existing) : null;

    const updated = await this.db
      .update(agents)
      .set({ ...normalizedPatch, updatedAt: new Date() } as Partial<typeof agents.$inferInsert>)
      .where(eq(agents.id, id))
      .returning()
      .then((r) => r[0] ?? null);

    if (!updated) return null;
    const normalized = normalizeAgentRow(updated);

    // Write config revision if fields changed
    if (shouldRecord && beforeSnapshot) {
      const afterSnapshot = this.buildConfigSnapshot(normalized);
      const changedKeys = CONFIG_REVISION_FIELDS.filter(
        (f) => JSON.stringify(beforeSnapshot[f]) !== JSON.stringify(afterSnapshot[f]),
      );
      if (changedKeys.length > 0) {
        await this.db.insert(agentConfigRevisions).values({
          companyId: normalized.companyId,
          agentId: normalized.id,
          createdByAgentId: options?.recordRevision?.createdByAgentId ?? null,
          createdByUserId: options?.recordRevision?.createdByUserId ?? null,
          source: options?.recordRevision?.source ?? 'patch',
          rolledBackFromRevisionId: null,
          changedKeys: changedKeys as string[],
          beforeConfig: beforeSnapshot as unknown as Record<string, unknown>,
          afterConfig: afterSnapshot as unknown as Record<string, unknown>,
        });
      }
    }

    return normalized;
  }

  async remove(id: string): Promise<AgentWithUrlKey | null> {
    const existing = await this.findById(id);
    if (!existing) return null;

    return this.db.transaction(async (tx) => {
      await tx.update(agents).set({ reportsTo: null }).where(eq(agents.reportsTo, id));
      await tx.delete(heartbeatRunEvents).where(eq(heartbeatRunEvents.agentId, id));
      await tx.delete(agentTaskSessions).where(eq(agentTaskSessions.agentId, id));
      await tx.delete(heartbeatRuns).where(eq(heartbeatRuns.agentId, id));
      await tx.delete(agentWakeupRequests).where(eq(agentWakeupRequests.agentId, id));
      await tx.delete(agentApiKeys).where(eq(agentApiKeys.agentId, id));
      await tx.delete(agentRuntimeState).where(eq(agentRuntimeState.agentId, id));
      const deleted = await tx.delete(agents).where(eq(agents.id, id)).returning().then((r) => r[0] ?? null);
      return deleted ? normalizeAgentRow(deleted) : null;
    });
  }

  async getChainOfCommand(agentId: string): Promise<ChainOfCommandEntry[]> {
    const chain: ChainOfCommandEntry[] = [];
    const visited = new Set<string>([agentId]);
    const start = await this.findById(agentId);
    let currentId = start?.reportsTo ?? null;

    while (currentId && !visited.has(currentId) && chain.length < 50) {
      visited.add(currentId);
      const mgr = await this.findById(currentId);
      if (!mgr) break;
      chain.push({ id: mgr.id, name: mgr.name, role: mgr.role, title: mgr.title ?? null });
      currentId = mgr.reportsTo ?? null;
    }
    return chain;
  }

  async resolveByReference(companyId: string, reference: string): Promise<ResolveByReferenceResult> {
    const raw = reference.trim();
    if (raw.length === 0) return { agent: null, ambiguous: false };

    if (isUuidLike(raw)) {
      const byId = await this.findById(raw);
      if (!byId || byId.companyId !== companyId) return { agent: null, ambiguous: false };
      return { agent: byId, ambiguous: false };
    }

    const urlKey = normalizeAgentUrlKey(raw);
    if (!urlKey) return { agent: null, ambiguous: false };

    const rows = await this.db.select().from(agents).where(eq(agents.companyId, companyId));
    const matches = rows
      .map(normalizeAgentRow)
      .filter((a) => a.urlKey === urlKey && a.status !== 'terminated');

    if (matches.length === 1) return { agent: matches[0] ?? null, ambiguous: false };
    if (matches.length > 1) return { agent: null, ambiguous: true };
    return { agent: null, ambiguous: false };
  }

  async getShortnameRows(companyId: string): Promise<{ id: string; name: string; status: string }[]> {
    return this.db
      .select({ id: agents.id, name: agents.name, status: agents.status })
      .from(agents)
      .where(eq(agents.companyId, companyId));
  }

  async pause(id: string, reason: 'manual' | 'budget' | 'system' = 'manual'): Promise<AgentWithUrlKey | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    if (existing.status === 'terminated') throw new Error('Cannot pause terminated agent');

    const updated = await this.db
      .update(agents)
      .set({ status: 'paused', pauseReason: reason, pausedAt: new Date(), updatedAt: new Date() })
      .where(eq(agents.id, id))
      .returning()
      .then((r) => r[0] ?? null);
    return updated ? normalizeAgentRow(updated) : null;
  }

  async resume(id: string): Promise<AgentWithUrlKey | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    if (existing.status === 'terminated') throw new Error('Cannot resume terminated agent');
    if (existing.status === 'pending_approval') throw new Error('Pending approval agents cannot be resumed');

    const updated = await this.db
      .update(agents)
      .set({ status: 'idle', pauseReason: null, pausedAt: null, updatedAt: new Date() })
      .where(eq(agents.id, id))
      .returning()
      .then((r) => r[0] ?? null);
    return updated ? normalizeAgentRow(updated) : null;
  }

  async terminate(id: string): Promise<AgentWithUrlKey | null> {
    const existing = await this.findById(id);
    if (!existing) return null;

    await this.db
      .update(agents)
      .set({ status: 'terminated', pauseReason: null, pausedAt: null, updatedAt: new Date() })
      .where(eq(agents.id, id));

    // Revoke all API keys
    await this.db
      .update(agentApiKeys)
      .set({ revokedAt: new Date() })
      .where(eq(agentApiKeys.agentId, id));

    return this.findById(id);
  }

  async activatePendingApproval(id: string): Promise<AgentWithUrlKey | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    if (existing.status !== 'pending_approval') return existing;

    const updated = await this.db
      .update(agents)
      .set({ status: 'idle', updatedAt: new Date() })
      .where(eq(agents.id, id))
      .returning()
      .then((r) => r[0] ?? null);
    return updated ? normalizeAgentRow(updated) : null;
  }

  private async assertNoCycle(agentId: string, reportsTo: string | null | undefined): Promise<void> {
    if (!reportsTo) return;
    if (reportsTo === agentId) throw new Error('Agent cannot report to itself');

    let cursor: string | null = reportsTo;
    while (cursor) {
      if (cursor === agentId) throw new Error('Reporting relationship would create cycle');
      const next = await this.findById(cursor);
      cursor = next?.reportsTo ?? null;
    }
  }

  async listConfigRevisions(agentId: string): Promise<Record<string, unknown>[]> {
    return this.db
      .select()
      .from(agentConfigRevisions)
      .where(eq(agentConfigRevisions.agentId, agentId))
      .orderBy(desc(agentConfigRevisions.createdAt));
  }

  async getConfigRevision(agentId: string, revisionId: string): Promise<Record<string, unknown> | null> {
    return this.db
      .select()
      .from(agentConfigRevisions)
      .where(and(eq(agentConfigRevisions.agentId, agentId), eq(agentConfigRevisions.id, revisionId)))
      .then((rows) => rows[0] ?? null);
  }

  async rollbackConfigRevision(
    agentId: string,
    revisionId: string,
    actor: { agentId?: string | null; userId?: string | null },
  ): Promise<AgentWithUrlKey | null> {
    const revision = await this.getConfigRevision(agentId, revisionId);
    if (!revision) return null;
    if (this.containsRedactedMarker(revision.afterConfig)) {
      throw new UnprocessableEntityException('Cannot roll back a revision that contains redacted secret values');
    }
    const patch = this.configPatchFromSnapshot(revision.afterConfig);
    return this.update(agentId, patch, {
      recordRevision: {
        createdByAgentId: actor.agentId ?? null,
        createdByUserId: actor.userId ?? null,
        source: 'rollback',
      },
    });
  }

  private containsRedactedMarker(value: unknown): boolean {
    if (value === '***REDACTED***') return true;
    if (Array.isArray(value)) return value.some((item) => this.containsRedactedMarker(item));
    if (typeof value !== 'object' || value === null) return false;
    return Object.values(value as Record<string, unknown>).some((entry) => this.containsRedactedMarker(entry));
  }

  private configPatchFromSnapshot(snapshot: unknown): Partial<Agent> {
    if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
      throw new UnprocessableEntityException('Invalid revision snapshot');
    }
    const s = snapshot as Record<string, unknown>;
    if (typeof s.name !== 'string' || s.name.length === 0) {
      throw new UnprocessableEntityException('Invalid revision snapshot: name');
    }
    if (typeof s.role !== 'string' || s.role.length === 0) {
      throw new UnprocessableEntityException('Invalid revision snapshot: role');
    }
    if (typeof s.adapterType !== 'string' || s.adapterType.length === 0) {
      throw new UnprocessableEntityException('Invalid revision snapshot: adapterType');
    }
    if (typeof s.budgetMonthlyCents !== 'number' || !Number.isFinite(s.budgetMonthlyCents)) {
      throw new UnprocessableEntityException('Invalid revision snapshot: budgetMonthlyCents');
    }
    const isPlainRecord = (v: unknown): v is Record<string, unknown> =>
      typeof v === 'object' && v !== null && !Array.isArray(v);
    return {
      name: s.name,
      role: s.role,
      title: typeof s.title === 'string' || s.title === null ? (s.title as string | null) : null,
      reportsTo: typeof s.reportsTo === 'string' || s.reportsTo === null ? (s.reportsTo as string | null) : null,
      capabilities: typeof s.capabilities === 'string' || s.capabilities === null ? (s.capabilities as string | null) : null,
      adapterType: s.adapterType,
      adapterConfig: isPlainRecord(s.adapterConfig) ? s.adapterConfig : {},
      runtimeConfig: isPlainRecord(s.runtimeConfig) ? s.runtimeConfig : {},
      budgetMonthlyCents: Math.max(0, Math.floor(s.budgetMonthlyCents)),
      metadata: isPlainRecord(s.metadata) || s.metadata === null ? s.metadata : null,
    } as Partial<Agent>;
  }

  private async assertShortnameAvailable(companyId: string, name: string, excludeAgentId?: string): Promise<void> {
    const candidateKey = normalizeAgentUrlKey(name);
    if (!candidateKey) return;

    const existing = await this.getShortnameRows(companyId);
    const collision = existing.some(
      (a) => a.status !== 'terminated' && a.id !== excludeAgentId && normalizeAgentUrlKey(a.name) === candidateKey,
    );
    if (collision) throw new Error(`Agent shortname '${candidateKey}' is already in use in this company`);
  }

  private buildConfigSnapshot(row: AgentWithUrlKey): Record<string, unknown> {
    return {
      name: row.name,
      role: row.role,
      title: row.title,
      reportsTo: row.reportsTo,
      capabilities: row.capabilities,
      adapterType: row.adapterType,
      adapterConfig: typeof row.adapterConfig === 'object' && row.adapterConfig ? row.adapterConfig : {},
      runtimeConfig: typeof row.runtimeConfig === 'object' && row.runtimeConfig ? row.runtimeConfig : {},
      budgetMonthlyCents: row.budgetMonthlyCents,
      metadata: row.metadata ?? null,
    };
  }
}
