import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
  UsePipes,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import type { Response } from 'express';

import { BoardMutationGuard } from '../../common/guards/board-mutation.guard.js';
import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/index.js';
import type { Actor } from '../../common/types/actor.types.js';
import type { CostDateRange } from '../../core/ports/index.js';
import { CostsService } from './costs.service.js';
import {
  createCostEventSchema,
  createFinanceEventSchema,
  upsertBudgetPolicySchema,
  resolveBudgetIncidentSchema,
  updateBudgetSchema,
} from './dto/index.js';

function parseDateRange(query: Record<string, unknown>): CostDateRange | undefined {
  const fromRaw = query.from as string | undefined;
  const toRaw = query.to as string | undefined;
  const from = fromRaw ? new Date(fromRaw) : undefined;
  const to = toRaw ? new Date(toRaw) : undefined;
  if (from && isNaN(from.getTime())) throw new BadRequestException("invalid 'from' date");
  if (to && isNaN(to.getTime())) throw new BadRequestException("invalid 'to' date");
  return (from || to) ? { from, to } : undefined;
}

function parseLimit(query: Record<string, unknown>): number {
  const raw = query.limit as string | undefined;
  if (!raw) return 100;
  const limit = Number.parseInt(raw, 10);
  if (!Number.isFinite(limit) || limit <= 0 || limit > 500) {
    throw new BadRequestException("invalid 'limit' value");
  }
  return limit;
}

@Controller()
export class CostsController {
  constructor(@Inject(CostsService) private readonly costsService: CostsService) {}

  // --- Cost Events ---

  @Post('companies/:companyId/cost-events')
  @UsePipes(new ZodValidationPipe(createCostEventSchema))
  async createCostEvent(
    @Param('companyId') companyId: string,
    @Body() body: Record<string, unknown>,
    @CurrentActor() actor: Actor,
    @Res() res: Response,
  ) {
    const event = await this.costsService.createCostEvent(companyId, body, actor);
    res.status(201).json(event);
  }

  // --- Finance Events ---

  @Post('companies/:companyId/finance-events')
  @UseGuards(BoardMutationGuard)
  @UsePipes(new ZodValidationPipe(createFinanceEventSchema))
  async createFinanceEvent(
    @Param('companyId') companyId: string,
    @Body() body: Record<string, unknown>,
    @Res() res: Response,
  ) {
    const event = await this.costsService.createFinanceEvent(companyId, body);
    res.status(201).json(event);
  }

  // --- Cost Aggregations ---

  @Get('companies/:companyId/costs/summary')
  summary(@Param('companyId') companyId: string, @Query() query: Record<string, unknown>) {
    return this.costsService.summary(companyId, parseDateRange(query));
  }

  @Get('companies/:companyId/costs/by-agent')
  byAgent(@Param('companyId') companyId: string, @Query() query: Record<string, unknown>) {
    return this.costsService.byAgent(companyId, parseDateRange(query));
  }

  @Get('companies/:companyId/costs/by-agent-model')
  byAgentModel(@Param('companyId') companyId: string, @Query() query: Record<string, unknown>) {
    return this.costsService.byAgentModel(companyId, parseDateRange(query));
  }

  @Get('companies/:companyId/costs/by-provider')
  byProvider(@Param('companyId') companyId: string, @Query() query: Record<string, unknown>) {
    return this.costsService.byProvider(companyId, parseDateRange(query));
  }

  @Get('companies/:companyId/costs/by-biller')
  byBiller(@Param('companyId') companyId: string, @Query() query: Record<string, unknown>) {
    return this.costsService.byBiller(companyId, parseDateRange(query));
  }

  @Get('companies/:companyId/costs/window-spend')
  windowSpend(@Param('companyId') companyId: string) {
    return this.costsService.windowSpend(companyId);
  }

  @Get('companies/:companyId/costs/by-project')
  byProject(@Param('companyId') companyId: string, @Query() query: Record<string, unknown>) {
    return this.costsService.byProject(companyId, parseDateRange(query));
  }

  // --- Finance Aggregations ---

  @Get('companies/:companyId/costs/finance-summary')
  financeSummary(@Param('companyId') companyId: string, @Query() query: Record<string, unknown>) {
    return this.costsService.financeSummary(companyId, parseDateRange(query));
  }

  @Get('companies/:companyId/costs/finance-by-biller')
  financeByBiller(@Param('companyId') companyId: string, @Query() query: Record<string, unknown>) {
    return this.costsService.financeByBiller(companyId, parseDateRange(query));
  }

  @Get('companies/:companyId/costs/finance-by-kind')
  financeByKind(@Param('companyId') companyId: string, @Query() query: Record<string, unknown>) {
    return this.costsService.financeByKind(companyId, parseDateRange(query));
  }

  @Get('companies/:companyId/costs/finance-events')
  financeEvents(@Param('companyId') companyId: string, @Query() query: Record<string, unknown>) {
    return this.costsService.financeList(companyId, parseDateRange(query), parseLimit(query));
  }

  // --- Quota Windows ---

  @Get('companies/:companyId/costs/quota-windows')
  @UseGuards(BoardMutationGuard)
  quotaWindows(@Param('companyId') companyId: string) {
    return this.costsService.quotaWindows(companyId);
  }

  // --- Budget Operations ---

  @Get('companies/:companyId/budgets/overview')
  budgetOverview(@Param('companyId') companyId: string) {
    return this.costsService.budgetOverview(companyId);
  }

  @Post('companies/:companyId/budgets/policies')
  @UseGuards(BoardMutationGuard)
  @UsePipes(new ZodValidationPipe(upsertBudgetPolicySchema))
  upsertBudgetPolicy(
    @Param('companyId') companyId: string,
    @Body() body: Record<string, unknown>,
    @CurrentActor() actor: Actor,
  ) {
    return this.costsService.upsertBudgetPolicy(companyId, body, actor.userId ?? 'board');
  }

  @Post('companies/:companyId/budget-incidents/:incidentId/resolve')
  @UseGuards(BoardMutationGuard)
  @UsePipes(new ZodValidationPipe(resolveBudgetIncidentSchema))
  resolveIncident(
    @Param('companyId') companyId: string,
    @Param('incidentId') incidentId: string,
    @Body() body: Record<string, unknown>,
    @CurrentActor() actor: Actor,
  ) {
    return this.costsService.resolveIncident(companyId, incidentId, body, actor.userId ?? 'board');
  }

  @Patch('companies/:companyId/budgets')
  @UseGuards(BoardMutationGuard)
  @UsePipes(new ZodValidationPipe(updateBudgetSchema))
  async updateCompanyBudget(
    @Param('companyId') companyId: string,
    @Body() body: { budgetMonthlyCents: number },
    @CurrentActor() actor: Actor,
  ) {
    // Update company budget and sync policy (bridged through budget service)
    const actorUserId = actor.userId ?? 'board';
    await this.costsService.upsertBudgetPolicy(companyId, {
      scopeType: 'company',
      scopeId: companyId,
      amount: body.budgetMonthlyCents,
      windowKind: 'calendar_month_utc',
    }, actorUserId);
    return { companyId, budgetMonthlyCents: body.budgetMonthlyCents };
  }

  @Patch('agents/:agentId/budgets')
  @UsePipes(new ZodValidationPipe(updateBudgetSchema))
  async updateAgentBudget(
    @Param('agentId') agentId: string,
    @Body() body: { budgetMonthlyCents: number },
    @CurrentActor() actor: Actor,
  ) {
    if (actor.type === 'agent' && actor.agentId !== agentId) {
      throw new ForbiddenException('Agent can only change its own budget');
    }
    return { agentId, budgetMonthlyCents: body.budgetMonthlyCents };
  }
}
