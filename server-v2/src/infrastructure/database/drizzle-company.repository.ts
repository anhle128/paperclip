import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import type { Db } from '@paperclipai/db';
import {
  companies,
  companyLogos,
  assets,
  agents,
  agentApiKeys,
  agentRuntimeState,
  agentTaskSessions,
  agentWakeupRequests,
  issues,
  issueComments,
  projects,
  goals,
  heartbeatRuns,
  heartbeatRunEvents,
  costEvents,
  financeEvents,
  approvalComments,
  approvals,
  activityLog,
  companySecrets,
  joinRequests,
  invites,
  principalPermissionGrants,
  companyMemberships,
} from '@paperclipai/db';

import { DATABASE } from './database.module.js';
import type { ICompanyRepository, EnrichedCompany, CompanyStats } from '../../core/ports/company.repository.js';
import type { Company } from '../../core/entities/company.entity.js';

const companySelection = {
  id: companies.id,
  name: companies.name,
  description: companies.description,
  status: companies.status,
  pauseReason: companies.pauseReason,
  pausedAt: companies.pausedAt,
  issuePrefix: companies.issuePrefix,
  issueCounter: companies.issueCounter,
  budgetMonthlyCents: companies.budgetMonthlyCents,
  spentMonthlyCents: companies.spentMonthlyCents,
  requireBoardApprovalForNewAgents: companies.requireBoardApprovalForNewAgents,
  brandColor: companies.brandColor,
  logoAssetId: companyLogos.assetId,
  createdAt: companies.createdAt,
  updatedAt: companies.updatedAt,
};

function enrichCompany<T extends { logoAssetId: string | null }>(row: T): T & { logoUrl: string | null } {
  return {
    ...row,
    logoUrl: row.logoAssetId ? `/api/assets/${row.logoAssetId}/content` : null,
  };
}

function currentUtcMonthWindow(now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  return {
    start: new Date(Date.UTC(year, month, 1, 0, 0, 0, 0)),
    end: new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0)),
  };
}

const ISSUE_PREFIX_FALLBACK = 'CMP';

function deriveIssuePrefixBase(name: string): string {
  const normalized = name.toUpperCase().replace(/[^A-Z]/g, '');
  return normalized.slice(0, 3) || ISSUE_PREFIX_FALLBACK;
}

function suffixForAttempt(attempt: number): string {
  if (attempt <= 1) return '';
  return 'A'.repeat(attempt - 1);
}

function isIssuePrefixConflict(error: unknown): boolean {
  const constraint = typeof error === 'object' && error !== null && 'constraint' in error
    ? (error as { constraint?: string }).constraint
    : typeof error === 'object' && error !== null && 'constraint_name' in error
      ? (error as { constraint_name?: string }).constraint_name
      : undefined;
  return typeof error === 'object'
    && error !== null
    && 'code' in error
    && (error as { code?: string }).code === '23505'
    && constraint === 'companies_issue_prefix_idx';
}

@Injectable()
export class DrizzleCompanyRepository implements ICompanyRepository {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  private getCompanyQuery(database: Pick<Db, 'select'> = this.db) {
    return database
      .select(companySelection)
      .from(companies)
      .leftJoin(companyLogos, eq(companyLogos.companyId, companies.id));
  }

  private async getMonthlySpend(companyIds: string[], database: Pick<Db, 'select'> = this.db): Promise<Map<string, number>> {
    if (companyIds.length === 0) return new Map();
    const { start, end } = currentUtcMonthWindow();
    const rows = await database
      .select({
        companyId: costEvents.companyId,
        spentMonthlyCents: sql<number>`coalesce(sum(${costEvents.costCents}), 0)::int`,
      })
      .from(costEvents)
      .where(and(inArray(costEvents.companyId, companyIds), gte(costEvents.occurredAt, start), lt(costEvents.occurredAt, end)))
      .groupBy(costEvents.companyId);
    return new Map(rows.map((r) => [r.companyId, Number(r.spentMonthlyCents ?? 0)]));
  }

  private async hydrateSpend<T extends { id: string; spentMonthlyCents: number }>(
    rows: T[],
    database: Pick<Db, 'select'> = this.db,
  ): Promise<T[]> {
    const spendMap = await this.getMonthlySpend(rows.map((r) => r.id), database);
    return rows.map((r) => ({ ...r, spentMonthlyCents: spendMap.get(r.id) ?? 0 }));
  }

  async findAll(): Promise<EnrichedCompany[]> {
    const rows = await this.getCompanyQuery();
    const hydrated = await this.hydrateSpend(rows);
    return hydrated.map((r) => enrichCompany(r) as EnrichedCompany);
  }

  async findById(id: string): Promise<EnrichedCompany | null> {
    const row = await this.getCompanyQuery().where(eq(companies.id, id)).then((rows) => rows[0] ?? null);
    if (!row) return null;
    const [hydrated] = await this.hydrateSpend([row]);
    return enrichCompany(hydrated) as EnrichedCompany;
  }

  async create(data: Partial<Company>): Promise<EnrichedCompany> {
    const created = await this.createWithUniquePrefix(data);
    const row = await this.getCompanyQuery().where(eq(companies.id, created.id)).then((rows) => rows[0] ?? null);
    if (!row) throw new Error('Company not found after creation');
    const [hydrated] = await this.hydrateSpend([row]);
    return enrichCompany(hydrated) as EnrichedCompany;
  }

  async update(id: string, data: Partial<Company> & { logoAssetId?: string | null }): Promise<EnrichedCompany | null> {
    return this.db.transaction(async (tx) => {
      const existing = await tx
        .select(companySelection)
        .from(companies)
        .leftJoin(companyLogos, eq(companyLogos.companyId, companies.id))
        .where(eq(companies.id, id))
        .then((rows) => rows[0] ?? null);
      if (!existing) return null;

      const { logoAssetId, ...companyPatch } = data;

      if (logoAssetId !== undefined && logoAssetId !== null) {
        const nextLogoAsset = await tx
          .select({ id: assets.id, companyId: assets.companyId })
          .from(assets)
          .where(eq(assets.id, logoAssetId))
          .then((rows) => rows[0] ?? null);
        if (!nextLogoAsset) throw new Error('Logo asset not found');
        if (nextLogoAsset.companyId !== existing.id) throw new Error('Logo asset must belong to the same company');
      }

      await tx
        .update(companies)
        .set({ ...companyPatch, updatedAt: new Date() })
        .where(eq(companies.id, id));

      if (logoAssetId === null) {
        await tx.delete(companyLogos).where(eq(companyLogos.companyId, id));
      } else if (logoAssetId !== undefined) {
        await tx
          .insert(companyLogos)
          .values({ companyId: id, assetId: logoAssetId })
          .onConflictDoUpdate({
            target: companyLogos.companyId,
            set: { assetId: logoAssetId, updatedAt: new Date() },
          });
      }

      if (logoAssetId !== undefined && existing.logoAssetId && existing.logoAssetId !== logoAssetId) {
        await tx.delete(assets).where(eq(assets.id, existing.logoAssetId));
      }

      const updatedRow = await tx
        .select(companySelection)
        .from(companies)
        .leftJoin(companyLogos, eq(companyLogos.companyId, companies.id))
        .where(eq(companies.id, id))
        .then((rows) => rows[0] ?? null);
      if (!updatedRow) return null;

      const [hydrated] = await this.hydrateSpend([updatedRow], tx);
      return enrichCompany(hydrated) as EnrichedCompany;
    });
  }

  async archive(id: string): Promise<EnrichedCompany | null> {
    return this.db.transaction(async (tx) => {
      const updated = await tx
        .update(companies)
        .set({ status: 'archived', updatedAt: new Date() })
        .where(eq(companies.id, id))
        .returning()
        .then((rows) => rows[0] ?? null);
      if (!updated) return null;

      const row = await tx
        .select(companySelection)
        .from(companies)
        .leftJoin(companyLogos, eq(companyLogos.companyId, companies.id))
        .where(eq(companies.id, id))
        .then((rows) => rows[0] ?? null);
      if (!row) return null;
      const [hydrated] = await this.hydrateSpend([row], tx);
      return enrichCompany(hydrated) as EnrichedCompany;
    });
  }

  async remove(id: string): Promise<Company | null> {
    return this.db.transaction(async (tx) => {
      // Delete child tables in dependency order (matches old server)
      await tx.delete(heartbeatRunEvents).where(eq(heartbeatRunEvents.companyId, id));
      await tx.delete(agentTaskSessions).where(eq(agentTaskSessions.companyId, id));
      await tx.delete(heartbeatRuns).where(eq(heartbeatRuns.companyId, id));
      await tx.delete(agentWakeupRequests).where(eq(agentWakeupRequests.companyId, id));
      await tx.delete(agentApiKeys).where(eq(agentApiKeys.companyId, id));
      await tx.delete(agentRuntimeState).where(eq(agentRuntimeState.companyId, id));
      await tx.delete(issueComments).where(eq(issueComments.companyId, id));
      await tx.delete(costEvents).where(eq(costEvents.companyId, id));
      await tx.delete(financeEvents).where(eq(financeEvents.companyId, id));
      await tx.delete(approvalComments).where(eq(approvalComments.companyId, id));
      await tx.delete(approvals).where(eq(approvals.companyId, id));
      await tx.delete(companySecrets).where(eq(companySecrets.companyId, id));
      await tx.delete(joinRequests).where(eq(joinRequests.companyId, id));
      await tx.delete(invites).where(eq(invites.companyId, id));
      await tx.delete(principalPermissionGrants).where(eq(principalPermissionGrants.companyId, id));
      await tx.delete(companyMemberships).where(eq(companyMemberships.companyId, id));
      await tx.delete(issues).where(eq(issues.companyId, id));
      await tx.delete(companyLogos).where(eq(companyLogos.companyId, id));
      await tx.delete(assets).where(eq(assets.companyId, id));
      await tx.delete(goals).where(eq(goals.companyId, id));
      await tx.delete(projects).where(eq(projects.companyId, id));
      await tx.delete(agents).where(eq(agents.companyId, id));
      await tx.delete(activityLog).where(eq(activityLog.companyId, id));
      const rows = await tx.delete(companies).where(eq(companies.id, id)).returning();
      return rows[0] ?? null;
    });
  }

  async stats(): Promise<CompanyStats> {
    const [agentRows, issueRows] = await Promise.all([
      this.db.select({ companyId: agents.companyId, count: count() }).from(agents).groupBy(agents.companyId),
      this.db.select({ companyId: issues.companyId, count: count() }).from(issues).groupBy(issues.companyId),
    ]);
    const result: CompanyStats = {};
    for (const row of agentRows) {
      result[row.companyId] = { agentCount: row.count, issueCount: 0 };
    }
    for (const row of issueRows) {
      if (result[row.companyId]) {
        result[row.companyId].issueCount = row.count;
      } else {
        result[row.companyId] = { agentCount: 0, issueCount: row.count };
      }
    }
    return result;
  }

  private async createWithUniquePrefix(data: Partial<Company>) {
    const base = deriveIssuePrefixBase(data.name ?? '');
    let suffix = 1;
    while (suffix < 10000) {
      const candidate = `${base}${suffixForAttempt(suffix)}`;
      try {
        const rows = await this.db
          .insert(companies)
          .values({ ...data, issuePrefix: candidate } as typeof companies.$inferInsert)
          .returning();
        return rows[0];
      } catch (error) {
        if (!isIssuePrefixConflict(error)) throw error;
      }
      suffix += 1;
    }
    throw new Error('Unable to allocate unique issue prefix');
  }
}
