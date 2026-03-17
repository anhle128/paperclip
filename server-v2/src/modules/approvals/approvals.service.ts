import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';

import { APPROVAL_REPO, type IApprovalRepository, type ApprovalComment } from '../../core/ports/index.js';
import type { Approval } from '../../core/entities/approval.entity.js';
import type { Actor } from '../../common/types/actor.types.js';
import { redactEventPayload } from '@paperclipai/server/redaction';
import { redactCurrentUserText } from '@paperclipai/server/log-redaction';

/** Statuses that can be resolved (approved/rejected) */
const RESOLVABLE_STATUSES = ['pending', 'revision_requested'];

/** Redact sensitive fields from approval payload before returning */
function redactApprovalPayload<T extends { payload: Record<string, unknown> }>(approval: T): T {
  return {
    ...approval,
    payload: redactEventPayload(approval.payload) ?? {},
  };
}

/** Extract actor info for activity logging */
function getActorInfo(actor: Actor) {
  return {
    actorType: actor.type === 'board' ? ('user' as const) : (actor.type as 'user' | 'agent' | 'none'),
    actorId: actor.type === 'board' ? (actor.userId ?? 'board') : (actor.agentId ?? actor.userId ?? 'unknown'),
    agentId: actor.agentId ?? null,
  };
}

@Injectable()
export class ApprovalsService {
  private readonly logger = new Logger(ApprovalsService.name);

  constructor(
    @Inject(APPROVAL_REPO) private readonly approvalRepo: IApprovalRepository,
  ) {}

  async list(companyId: string, status?: string): Promise<Approval[]> {
    const result = await this.approvalRepo.findByCompany(companyId, status);
    return result.map((a) => redactApprovalPayload(a));
  }

  async getById(id: string): Promise<Approval> {
    const approval = await this.approvalRepo.findById(id);
    if (!approval) throw new NotFoundException('Approval not found');
    return redactApprovalPayload(approval);
  }

  /** Get raw approval (unredacted) for internal checks */
  async getRaw(id: string): Promise<Approval | null> {
    return this.approvalRepo.findById(id);
  }

  async create(
    companyId: string,
    data: {
      type: string;
      payload: Record<string, unknown>;
      requestedByAgentId?: string | null;
      requestedByUserId?: string | null;
    },
    actor: Actor,
    issueIds?: string[],
  ): Promise<Approval> {
    const actorInfo = getActorInfo(actor);
    const approval = await this.approvalRepo.create(companyId, {
      type: data.type,
      payload: data.payload,
      requestedByAgentId: data.requestedByAgentId ?? (actor.type === 'agent' ? actor.agentId ?? null : null),
      requestedByUserId: actorInfo.actorType === 'user' ? actorInfo.actorId : null,
      status: 'pending',
      decisionNote: null,
      decidedByUserId: null,
      decidedAt: null,
      updatedAt: new Date(),
    });

    // Link issues if provided
    const uniqueIssueIds = issueIds ? Array.from(new Set(issueIds.filter((id): id is string => typeof id === 'string'))) : [];
    if (uniqueIssueIds.length > 0) {
      await this.approvalRepo.linkIssues(approval.id, companyId, uniqueIssueIds, {
        agentId: actorInfo.agentId,
        userId: actorInfo.actorType === 'user' ? actorInfo.actorId : null,
      });
    }

    return redactApprovalPayload(approval);
  }

  async approve(
    id: string,
    decidedByUserId: string,
    decisionNote?: string | null,
  ): Promise<{ approval: Approval; applied: boolean }> {
    const existing = await this.approvalRepo.findById(id);
    if (!existing) throw new NotFoundException('Approval not found');

    // Already in target status — idempotent
    if (existing.status === 'approved') {
      return { approval: redactApprovalPayload(existing), applied: false };
    }

    if (!RESOLVABLE_STATUSES.includes(existing.status)) {
      throw new UnprocessableEntityException('Only pending or revision requested approvals can be approved');
    }

    const now = new Date();
    const updated = await this.approvalRepo.updateWhereStatus(id, RESOLVABLE_STATUSES, {
      status: 'approved',
      decidedByUserId,
      decisionNote: decisionNote ?? null,
      decidedAt: now,
      updatedAt: now,
    });

    if (updated) {
      // hire_agent side effects deferred to US-020/US-021 (Agents module)
      return { approval: redactApprovalPayload(updated), applied: true };
    }

    // Race condition: re-fetch and check
    const latest = await this.approvalRepo.findById(id);
    if (latest?.status === 'approved') {
      return { approval: redactApprovalPayload(latest), applied: false };
    }

    throw new UnprocessableEntityException('Only pending or revision requested approvals can be approved');
  }

  async reject(
    id: string,
    decidedByUserId: string,
    decisionNote?: string | null,
  ): Promise<{ approval: Approval; applied: boolean }> {
    const existing = await this.approvalRepo.findById(id);
    if (!existing) throw new NotFoundException('Approval not found');

    if (existing.status === 'rejected') {
      return { approval: redactApprovalPayload(existing), applied: false };
    }

    if (!RESOLVABLE_STATUSES.includes(existing.status)) {
      throw new UnprocessableEntityException('Only pending or revision requested approvals can be rejected');
    }

    const now = new Date();
    const updated = await this.approvalRepo.updateWhereStatus(id, RESOLVABLE_STATUSES, {
      status: 'rejected',
      decidedByUserId,
      decisionNote: decisionNote ?? null,
      decidedAt: now,
      updatedAt: now,
    });

    if (updated) {
      // hire_agent rejection side effects deferred to US-020/US-021 (Agents module)
      return { approval: redactApprovalPayload(updated), applied: true };
    }

    const latest = await this.approvalRepo.findById(id);
    if (latest?.status === 'rejected') {
      return { approval: redactApprovalPayload(latest), applied: false };
    }

    throw new UnprocessableEntityException('Only pending or revision requested approvals can be rejected');
  }

  async requestRevision(
    id: string,
    decidedByUserId: string,
    decisionNote?: string | null,
  ): Promise<Approval> {
    const existing = await this.approvalRepo.findById(id);
    if (!existing) throw new NotFoundException('Approval not found');

    if (existing.status !== 'pending') {
      throw new UnprocessableEntityException('Only pending approvals can request revision');
    }

    const now = new Date();
    const updated = await this.approvalRepo.update(id, {
      status: 'revision_requested',
      decidedByUserId,
      decisionNote: decisionNote ?? null,
      decidedAt: now,
      updatedAt: now,
    });
    if (!updated) throw new NotFoundException('Approval not found');
    return redactApprovalPayload(updated);
  }

  async resubmit(
    id: string,
    payload?: Record<string, unknown>,
    actor?: Actor,
  ): Promise<Approval> {
    const existing = await this.approvalRepo.findById(id);
    if (!existing) throw new NotFoundException('Approval not found');

    if (existing.status !== 'revision_requested') {
      throw new UnprocessableEntityException('Only revision requested approvals can be resubmitted');
    }

    // Agent can only resubmit their own approvals
    if (actor?.type === 'agent' && actor.agentId !== existing.requestedByAgentId) {
      throw new ForbiddenException('Only requesting agent can resubmit this approval');
    }

    const now = new Date();
    const updated = await this.approvalRepo.update(id, {
      status: 'pending',
      payload: payload ?? existing.payload,
      decisionNote: null,
      decidedByUserId: null,
      decidedAt: null,
      updatedAt: now,
    });
    if (!updated) throw new NotFoundException('Approval not found');
    return redactApprovalPayload(updated);
  }

  async listIssuesForApproval(id: string): Promise<Record<string, unknown>[]> {
    const approval = await this.approvalRepo.findById(id);
    if (!approval) throw new NotFoundException('Approval not found');
    return this.approvalRepo.listIssuesForApproval(id);
  }

  async listComments(id: string): Promise<ApprovalComment[]> {
    const approval = await this.approvalRepo.findById(id);
    if (!approval) throw new NotFoundException('Approval not found');
    const comments = await this.approvalRepo.listComments(id);
    return comments.map((c) => ({
      ...c,
      body: redactCurrentUserText(c.body),
    }));
  }

  async addComment(
    id: string,
    body: string,
    actor: Actor,
  ): Promise<ApprovalComment> {
    const approval = await this.approvalRepo.findById(id);
    if (!approval) throw new NotFoundException('Approval not found');

    const actorInfo = getActorInfo(actor);
    const redactedBody = redactCurrentUserText(body);

    const comment = await this.approvalRepo.addComment(id, approval.companyId, redactedBody, {
      agentId: actorInfo.agentId ?? undefined,
      userId: actorInfo.actorType === 'user' ? actorInfo.actorId : undefined,
    });

    return {
      ...comment,
      body: redactCurrentUserText(comment.body),
    };
  }
}
