import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import { ISSUE_REPO, type IIssueRepository } from '../../core/ports/index.js';
import type { Issue } from '../../core/entities/issue.entity.js';
import type { Actor } from '../../common/types/actor.types.js';
import type { CheckoutIssueDto } from './dto/checkout-issue.dto.js';

/** Determines if assignee should be woken after checkout. */
export function shouldWakeAssigneeOnCheckout(input: {
  actorType: 'board' | 'agent' | 'none';
  actorAgentId: string | null;
  checkoutAgentId: string;
  checkoutRunId: string | null;
}): boolean {
  if (input.actorType !== 'agent') return true;
  if (!input.actorAgentId) return true;
  if (input.actorAgentId !== input.checkoutAgentId) return true;
  if (!input.checkoutRunId) return true;
  return false;
}

@Injectable()
export class IssuesCheckoutService {
  constructor(
    @Inject(ISSUE_REPO) private readonly issueRepo: IIssueRepository,
  ) {}

  /**
   * Checkout an issue for an agent. Validates project budget status,
   * agent self-checkout restriction, and run ID requirement.
   */
  async checkout(
    id: string,
    dto: CheckoutIssueDto,
    actor: Actor,
    projectService?: { getById(id: string): Promise<{ pausedAt: Date | null; pauseReason: string | null } | null> },
  ): Promise<Issue> {
    const issue = await this.issueRepo.findById(id);
    if (!issue) throw new NotFoundException('Issue not found');

    // Check project budget pause
    if (issue.projectId && projectService) {
      const project = await projectService.getById(issue.projectId);
      if (project?.pausedAt) {
        throw new ConflictException(
          project.pauseReason === 'budget'
            ? 'Project is paused because its budget hard-stop was reached'
            : 'Project is paused',
        );
      }
    }

    // Agent can only checkout as itself
    if (actor.type === 'agent' && actor.agentId !== dto.agentId) {
      throw new ForbiddenException('Agent can only checkout as itself');
    }

    // Require runId for agent actors
    const checkoutRunId = this.requireAgentRunId(actor);

    return this.issueRepo.checkout(id, dto.agentId, dto.expectedStatuses, checkoutRunId);
  }

  /**
   * Release an issue from checkout, returning it to todo status.
   */
  async release(id: string, actor: Actor): Promise<Issue> {
    const existing = await this.issueRepo.findById(id);
    if (!existing) throw new NotFoundException('Issue not found');

    const actorRunId = this.requireAgentRunId(actor);

    const released = await this.issueRepo.release(
      id,
      actor.type === 'agent' ? actor.agentId ?? undefined : undefined,
      actorRunId,
    );
    if (!released) throw new NotFoundException('Issue not found');
    return released;
  }

  /** Extract run ID from agent actor, throw if agent has no runId. */
  private requireAgentRunId(actor: Actor): string | null {
    if (actor.type !== 'agent') return null;
    const runId = actor.runId?.trim();
    if (runId) return runId;
    throw new UnauthorizedException('Agent run id required');
  }
}
