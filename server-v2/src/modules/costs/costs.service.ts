import { Inject, Injectable, BadRequestException, NotFoundException, ForbiddenException } from '@nestjs/common';

import { DATABASE } from '../../infrastructure/database/index.js';
import type { Db } from '@paperclipai/db';
import {
  COST_REPO,
  type ICostRepository,
  type CostDateRange,
} from '../../core/ports/index.js';
import type { Actor } from '../../common/types/actor.types.js';

// Old server service factories bridged via sub-exports
import { financeService } from '@paperclipai/server/services/finance';
import { budgetService, type BudgetServiceHooks } from '@paperclipai/server/services/budgets';
import { fetchAllQuotaWindows } from '@paperclipai/server/services/quota-windows';

@Injectable()
export class CostsService {
  private readonly finance: ReturnType<typeof financeService>;
  private readonly budgets: ReturnType<typeof budgetService>;

  constructor(
    @Inject(COST_REPO) private readonly costRepo: ICostRepository,
    @Inject(DATABASE) private readonly db: Db,
  ) {
    // Budget hooks placeholder — heartbeat cancellation wired in US-031
    const budgetHooks: BudgetServiceHooks = {};
    this.finance = financeService(this.db);
    this.budgets = budgetService(this.db, budgetHooks);
  }

  // --- Cost Events ---

  async createCostEvent(companyId: string, body: Record<string, unknown>, actor: Actor) {
    if (actor.type === 'agent' && actor.agentId !== body.agentId) {
      throw new ForbiddenException('Agent can only report its own costs');
    }

    const event = await this.costRepo.createEvent(companyId, {
      ...(body as any),
      companyId,
      occurredAt: new Date(body.occurredAt as string),
    });

    // Evaluate budget thresholds after cost event creation
    await this.budgets.evaluateCostEvent(event);

    return event;
  }

  // --- Cost Aggregations ---

  summary(companyId: string, range?: CostDateRange) {
    return this.costRepo.summary(companyId, range);
  }

  byAgent(companyId: string, range?: CostDateRange) {
    return this.costRepo.byAgent(companyId, range);
  }

  byAgentModel(companyId: string, range?: CostDateRange) {
    return this.costRepo.byAgentModel(companyId, range);
  }

  byProvider(companyId: string, range?: CostDateRange) {
    return this.costRepo.byProvider(companyId, range);
  }

  byBiller(companyId: string, range?: CostDateRange) {
    return this.costRepo.byBiller(companyId, range);
  }

  windowSpend(companyId: string) {
    return this.costRepo.windowSpend(companyId);
  }

  byProject(companyId: string, range?: CostDateRange) {
    return this.costRepo.byProject(companyId, range);
  }

  // --- Finance Events (bridged from old server) ---

  async createFinanceEvent(companyId: string, body: Record<string, unknown>) {
    return this.finance.createEvent(companyId, {
      ...(body as any),
      occurredAt: new Date(body.occurredAt as string),
    });
  }

  financeSummary(companyId: string, range?: CostDateRange) {
    return this.finance.summary(companyId, range);
  }

  financeByBiller(companyId: string, range?: CostDateRange) {
    return this.finance.byBiller(companyId, range);
  }

  financeByKind(companyId: string, range?: CostDateRange) {
    return this.finance.byKind(companyId, range);
  }

  financeList(companyId: string, range?: CostDateRange, limit = 100) {
    return this.finance.list(companyId, range, limit);
  }

  // --- Budget Operations (bridged from old server) ---

  budgetOverview(companyId: string) {
    return this.budgets.overview(companyId);
  }

  upsertBudgetPolicy(companyId: string, body: Record<string, unknown>, actorUserId: string) {
    return this.budgets.upsertPolicy(companyId, body as any, actorUserId);
  }

  resolveIncident(companyId: string, incidentId: string, body: Record<string, unknown>, actorUserId: string) {
    return this.budgets.resolveIncident(companyId, incidentId, body as any, actorUserId);
  }

  // --- Quota Windows ---

  async quotaWindows(companyId: string) {
    return fetchAllQuotaWindows();
  }
}
