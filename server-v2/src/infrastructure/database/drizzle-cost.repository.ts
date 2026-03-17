import { Injectable, Inject } from '@nestjs/common';
import {
  and,
  desc,
  eq,
  gte,
  isNotNull,
  lt,
  lte,
  sql,
} from 'drizzle-orm';
import {
  activityLog,
  agents,
  companies,
  costEvents,
  issues,
  projects,
} from '@paperclipai/db';

import { DATABASE } from './database.module.js';
import type { Db } from '@paperclipai/db';
import type { Cost } from '../../core/entities/cost.entity.js';
import type {
  ICostRepository,
  CostDateRange,
  CostSummary,
  CostByAgent,
  CostByProvider,
  CostByBiller,
  CostByAgentModel,
  CostWindowSpendRow,
  CostByProject,
} from '../../core/ports/cost.repository.js';

const METERED_BILLING_TYPE = 'metered_api';
const SUBSCRIPTION_BILLING_TYPES = ['subscription_included', 'subscription_overage'] as const;

// Reusable SQL fragments for subscription billing type IN clause
const subscriptionInClause = sql.join(
  SUBSCRIPTION_BILLING_TYPES.map((v) => sql`${v}`),
  sql`, `,
);

function dateRangeConditions(companyId: string, range?: CostDateRange) {
  const conditions: ReturnType<typeof eq>[] = [eq(costEvents.companyId, companyId)];
  if (range?.from) conditions.push(gte(costEvents.occurredAt, range.from));
  if (range?.to) conditions.push(lte(costEvents.occurredAt, range.to));
  return conditions;
}

function currentUtcMonthWindow(now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  return {
    start: new Date(Date.UTC(year, month, 1, 0, 0, 0, 0)),
    end: new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0)),
  };
}

// Common aggregation select fields for cost queries with subscription breakdown
function costAggregationFields() {
  return {
    costCents: sql<number>`coalesce(sum(${costEvents.costCents}), 0)::int`,
    inputTokens: sql<number>`coalesce(sum(${costEvents.inputTokens}), 0)::int`,
    cachedInputTokens: sql<number>`coalesce(sum(${costEvents.cachedInputTokens}), 0)::int`,
    outputTokens: sql<number>`coalesce(sum(${costEvents.outputTokens}), 0)::int`,
    apiRunCount:
      sql<number>`count(distinct case when ${costEvents.billingType} = ${METERED_BILLING_TYPE} then ${costEvents.heartbeatRunId} end)::int`,
    subscriptionRunCount:
      sql<number>`count(distinct case when ${costEvents.billingType} in (${subscriptionInClause}) then ${costEvents.heartbeatRunId} end)::int`,
    subscriptionCachedInputTokens:
      sql<number>`coalesce(sum(case when ${costEvents.billingType} in (${subscriptionInClause}) then ${costEvents.cachedInputTokens} else 0 end), 0)::int`,
    subscriptionInputTokens:
      sql<number>`coalesce(sum(case when ${costEvents.billingType} in (${subscriptionInClause}) then ${costEvents.inputTokens} else 0 end), 0)::int`,
    subscriptionOutputTokens:
      sql<number>`coalesce(sum(case when ${costEvents.billingType} in (${subscriptionInClause}) then ${costEvents.outputTokens} else 0 end), 0)::int`,
  };
}

@Injectable()
export class DrizzleCostRepository implements ICostRepository {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  async createEvent(companyId: string, data: Omit<Cost, 'id' | 'createdAt'>): Promise<Cost> {
    const event = await this.db
      .insert(costEvents)
      .values({
        ...data,
        companyId,
        biller: data.biller ?? data.provider,
        billingType: data.billingType ?? 'unknown',
        cachedInputTokens: data.cachedInputTokens ?? 0,
      })
      .returning()
      .then((rows) => rows[0]);

    // Update monthly spend totals for agent and company
    const { start, end } = currentUtcMonthWindow();
    const [agentSpendRow, companySpendRow] = await Promise.all([
      this.db
        .select({ total: sql<number>`coalesce(sum(${costEvents.costCents}), 0)::int` })
        .from(costEvents)
        .where(and(
          eq(costEvents.companyId, companyId),
          eq(costEvents.agentId, event.agentId),
          gte(costEvents.occurredAt, start),
          lt(costEvents.occurredAt, end),
        )),
      this.db
        .select({ total: sql<number>`coalesce(sum(${costEvents.costCents}), 0)::int` })
        .from(costEvents)
        .where(and(
          eq(costEvents.companyId, companyId),
          gte(costEvents.occurredAt, start),
          lt(costEvents.occurredAt, end),
        )),
    ]);

    await Promise.all([
      this.db
        .update(agents)
        .set({ spentMonthlyCents: Number(agentSpendRow[0]?.total ?? 0), updatedAt: new Date() })
        .where(eq(agents.id, event.agentId)),
      this.db
        .update(companies)
        .set({ spentMonthlyCents: Number(companySpendRow[0]?.total ?? 0), updatedAt: new Date() })
        .where(eq(companies.id, companyId)),
    ]);

    return event as Cost;
  }

  async summary(companyId: string, range?: CostDateRange): Promise<CostSummary> {
    const company = await this.db
      .select()
      .from(companies)
      .where(eq(companies.id, companyId))
      .then((rows) => rows[0] ?? null);

    if (!company) throw new Error('Company not found');

    const conditions = dateRangeConditions(companyId, range);
    const [{ total }] = await this.db
      .select({ total: sql<number>`coalesce(sum(${costEvents.costCents}), 0)::int` })
      .from(costEvents)
      .where(and(...conditions));

    const spendCents = Number(total);
    const utilization = company.budgetMonthlyCents > 0
      ? (spendCents / company.budgetMonthlyCents) * 100
      : 0;

    return {
      companyId,
      spendCents,
      budgetCents: company.budgetMonthlyCents,
      utilizationPercent: Number(utilization.toFixed(2)),
    };
  }

  async byAgent(companyId: string, range?: CostDateRange): Promise<CostByAgent[]> {
    const conditions = dateRangeConditions(companyId, range);
    return this.db
      .select({
        agentId: costEvents.agentId,
        agentName: agents.name,
        agentStatus: agents.status,
        ...costAggregationFields(),
      })
      .from(costEvents)
      .leftJoin(agents, eq(costEvents.agentId, agents.id))
      .where(and(...conditions))
      .groupBy(costEvents.agentId, agents.name, agents.status)
      .orderBy(desc(sql`coalesce(sum(${costEvents.costCents}), 0)::int`)) as Promise<CostByAgent[]>;
  }

  async byProvider(companyId: string, range?: CostDateRange): Promise<CostByProvider[]> {
    const conditions = dateRangeConditions(companyId, range);
    return this.db
      .select({
        provider: costEvents.provider,
        biller: costEvents.biller,
        billingType: costEvents.billingType,
        model: costEvents.model,
        ...costAggregationFields(),
      })
      .from(costEvents)
      .where(and(...conditions))
      .groupBy(costEvents.provider, costEvents.biller, costEvents.billingType, costEvents.model)
      .orderBy(desc(sql`coalesce(sum(${costEvents.costCents}), 0)::int`)) as Promise<CostByProvider[]>;
  }

  async byBiller(companyId: string, range?: CostDateRange): Promise<CostByBiller[]> {
    const conditions = dateRangeConditions(companyId, range);
    return this.db
      .select({
        biller: costEvents.biller,
        ...costAggregationFields(),
        providerCount: sql<number>`count(distinct ${costEvents.provider})::int`,
        modelCount: sql<number>`count(distinct ${costEvents.model})::int`,
      })
      .from(costEvents)
      .where(and(...conditions))
      .groupBy(costEvents.biller)
      .orderBy(desc(sql`coalesce(sum(${costEvents.costCents}), 0)::int`)) as Promise<CostByBiller[]>;
  }

  async byAgentModel(companyId: string, range?: CostDateRange): Promise<CostByAgentModel[]> {
    const conditions = dateRangeConditions(companyId, range);
    return this.db
      .select({
        agentId: costEvents.agentId,
        agentName: agents.name,
        provider: costEvents.provider,
        biller: costEvents.biller,
        billingType: costEvents.billingType,
        model: costEvents.model,
        costCents: sql<number>`coalesce(sum(${costEvents.costCents}), 0)::int`,
        inputTokens: sql<number>`coalesce(sum(${costEvents.inputTokens}), 0)::int`,
        cachedInputTokens: sql<number>`coalesce(sum(${costEvents.cachedInputTokens}), 0)::int`,
        outputTokens: sql<number>`coalesce(sum(${costEvents.outputTokens}), 0)::int`,
      })
      .from(costEvents)
      .leftJoin(agents, eq(costEvents.agentId, agents.id))
      .where(and(...conditions))
      .groupBy(
        costEvents.agentId, agents.name,
        costEvents.provider, costEvents.biller, costEvents.billingType, costEvents.model,
      )
      .orderBy(costEvents.provider, costEvents.biller, costEvents.billingType, costEvents.model) as Promise<CostByAgentModel[]>;
  }

  async windowSpend(companyId: string): Promise<CostWindowSpendRow[]> {
    const windows = [
      { label: '5h', hours: 5 },
      { label: '24h', hours: 24 },
      { label: '7d', hours: 168 },
    ] as const;

    const results = await Promise.all(
      windows.map(async ({ label, hours }) => {
        const since = new Date(Date.now() - hours * 60 * 60 * 1000);
        const rows = await this.db
          .select({
            provider: costEvents.provider,
            biller: sql<string>`case when count(distinct ${costEvents.biller}) = 1 then min(${costEvents.biller}) else 'mixed' end`,
            costCents: sql<number>`coalesce(sum(${costEvents.costCents}), 0)::int`,
            inputTokens: sql<number>`coalesce(sum(${costEvents.inputTokens}), 0)::int`,
            cachedInputTokens: sql<number>`coalesce(sum(${costEvents.cachedInputTokens}), 0)::int`,
            outputTokens: sql<number>`coalesce(sum(${costEvents.outputTokens}), 0)::int`,
          })
          .from(costEvents)
          .where(and(
            eq(costEvents.companyId, companyId),
            gte(costEvents.occurredAt, since),
          ))
          .groupBy(costEvents.provider)
          .orderBy(desc(sql`coalesce(sum(${costEvents.costCents}), 0)::int`));

        return rows.map((row) => ({
          provider: row.provider,
          biller: row.biller,
          window: label as string,
          windowHours: hours,
          costCents: row.costCents,
          inputTokens: row.inputTokens,
          cachedInputTokens: row.cachedInputTokens,
          outputTokens: row.outputTokens,
        }));
      }),
    );

    return results.flat();
  }

  async byProject(companyId: string, range?: CostDateRange): Promise<CostByProject[]> {
    const issueIdAsText = sql<string>`${issues.id}::text`;
    const runProjectLinks = this.db
      .selectDistinctOn([activityLog.runId, issues.projectId], {
        runId: activityLog.runId,
        projectId: issues.projectId,
      })
      .from(activityLog)
      .innerJoin(
        issues,
        and(
          eq(activityLog.entityType, 'issue'),
          eq(activityLog.entityId, issueIdAsText),
        ),
      )
      .where(and(
        eq(activityLog.companyId, companyId),
        eq(issues.companyId, companyId),
        isNotNull(activityLog.runId),
        isNotNull(issues.projectId),
      ))
      .orderBy(activityLog.runId, issues.projectId, desc(activityLog.createdAt))
      .as('run_project_links');

    const effectiveProjectId = sql<string | null>`coalesce(${costEvents.projectId}, ${runProjectLinks.projectId})`;
    const conditions = dateRangeConditions(companyId, range);
    const costCentsExpr = sql<number>`coalesce(sum(${costEvents.costCents}), 0)::int`;

    return this.db
      .select({
        projectId: effectiveProjectId,
        projectName: projects.name,
        costCents: costCentsExpr,
        inputTokens: sql<number>`coalesce(sum(${costEvents.inputTokens}), 0)::int`,
        cachedInputTokens: sql<number>`coalesce(sum(${costEvents.cachedInputTokens}), 0)::int`,
        outputTokens: sql<number>`coalesce(sum(${costEvents.outputTokens}), 0)::int`,
      })
      .from(costEvents)
      .leftJoin(runProjectLinks, eq(costEvents.heartbeatRunId, runProjectLinks.runId))
      .innerJoin(projects, sql`${projects.id} = ${effectiveProjectId}`)
      .where(and(...conditions, sql`${effectiveProjectId} is not null`))
      .groupBy(effectiveProjectId, projects.name)
      .orderBy(desc(costCentsExpr)) as Promise<CostByProject[]>;
  }
}
