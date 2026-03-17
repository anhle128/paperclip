import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { ISSUE_REPO, type IIssueRepository, type IssueListFilters } from '../../core/ports/index.js';
import type { Issue } from '../../core/entities/issue.entity.js';
import type { Actor } from '../../common/types/actor.types.js';
import type { CreateIssueDto } from './dto/create-issue.dto.js';
import type { UpdateIssueDto } from './dto/update-issue.dto.js';

const ALL_ISSUE_STATUSES = ['backlog', 'todo', 'in_progress', 'in_review', 'blocked', 'done', 'cancelled'];

function assertTransition(from: string, to: string): void {
  if (from === to) return;
  if (!ALL_ISSUE_STATUSES.includes(to)) {
    throw new ConflictException(`Unknown issue status: ${to}`);
  }
}

function applyStatusSideEffects(
  status: string | undefined,
  existing: Issue,
  patch: Partial<Issue>,
): void {
  if (!status) return;

  if (status === 'in_progress' && !existing.startedAt) {
    patch.startedAt = new Date();
  }
  if (status === 'done') {
    patch.completedAt = new Date();
  }
  if (status === 'cancelled') {
    patch.cancelledAt = new Date();
  }
  if (status !== 'done') {
    patch.completedAt = null;
  }
  if (status !== 'cancelled') {
    patch.cancelledAt = null;
  }
  if (status !== 'in_progress') {
    patch.checkoutRunId = null;
  }
}

@Injectable()
export class IssuesService {
  constructor(
    @Inject(ISSUE_REPO) private readonly issueRepo: IIssueRepository,
  ) {}

  async list(companyId: string, filters?: IssueListFilters) {
    return this.issueRepo.findByCompany(companyId, filters);
  }

  async getById(id: string, actor: Actor): Promise<Issue> {
    const resolvedId = await this.resolveId(id);
    const issue = await this.issueRepo.findById(resolvedId);
    if (!issue) throw new NotFoundException('Issue not found');
    return issue;
  }

  async create(companyId: string, dto: CreateIssueDto, actor: Actor): Promise<Issue> {
    if (dto.assigneeAgentId && dto.assigneeUserId) {
      throw new UnprocessableEntityException('Issue can only have one assignee');
    }
    if (dto.status === 'in_progress' && !dto.assigneeAgentId && !dto.assigneeUserId) {
      throw new UnprocessableEntityException('in_progress issues require an assignee');
    }

    // Validate assignees
    if (dto.assigneeAgentId) {
      await this.issueRepo.assertAssignableAgent(companyId, dto.assigneeAgentId);
    }
    if (dto.assigneeUserId) {
      await this.issueRepo.assertAssignableUser(companyId, dto.assigneeUserId);
    }

    return this.issueRepo.createInTransaction({
      companyId,
      issueData: {
        companyId,
        projectId: dto.projectId ?? null,
        goalId: dto.goalId ?? null,
        parentId: dto.parentId ?? null,
        title: dto.title,
        description: dto.description ?? null,
        status: dto.status ?? 'backlog',
        priority: dto.priority ?? 'medium',
        assigneeAgentId: dto.assigneeAgentId ?? null,
        assigneeUserId: dto.assigneeUserId ?? null,
        checkoutRunId: null,
        executionRunId: null,
        executionAgentNameKey: null,
        executionLockedAt: null,
        createdByAgentId: actor.type === 'agent' ? (actor.agentId ?? null) : null,
        createdByUserId: actor.type === 'board' ? (actor.userId ?? null) : null,
        requestDepth: dto.requestDepth ?? 0,
        billingCode: dto.billingCode ?? null,
        assigneeAdapterOverrides: (dto.assigneeAdapterOverrides as Record<string, unknown>) ?? null,
        executionWorkspaceSettings: (dto.executionWorkspaceSettings as Record<string, unknown>) ?? null,
        startedAt: dto.status === 'in_progress' ? new Date() : null,
        completedAt: dto.status === 'done' ? new Date() : null,
        cancelledAt: dto.status === 'cancelled' ? new Date() : null,
        hiddenAt: null,
      },
      labelIds: dto.labelIds,
    });
  }

  async update(id: string, dto: UpdateIssueDto, _actor: Actor): Promise<Issue> {
    const resolvedId = await this.resolveId(id);

    const existing = await this.issueRepo.findById(resolvedId);
    if (!existing) throw new NotFoundException('Issue not found');

    const { comment: _comment, hiddenAt: hiddenAtRaw, labelIds, ...updateFields } = dto;

    // Validate status transition
    if (updateFields.status) {
      assertTransition(existing.status, updateFields.status);
    }

    const patch: Partial<Issue> = { ...updateFields } as Partial<Issue>;

    if (hiddenAtRaw !== undefined) {
      patch.hiddenAt = hiddenAtRaw ? new Date(hiddenAtRaw) : null;
    }

    // Resolve next assignees
    const nextAssigneeAgentId = updateFields.assigneeAgentId !== undefined
      ? updateFields.assigneeAgentId
      : existing.assigneeAgentId;
    const nextAssigneeUserId = updateFields.assigneeUserId !== undefined
      ? updateFields.assigneeUserId
      : existing.assigneeUserId;

    if (nextAssigneeAgentId && nextAssigneeUserId) {
      throw new UnprocessableEntityException('Issue can only have one assignee');
    }
    if (patch.status === 'in_progress' && !nextAssigneeAgentId && !nextAssigneeUserId) {
      throw new UnprocessableEntityException('in_progress issues require an assignee');
    }

    // Validate assignees if changed
    if (updateFields.assigneeAgentId) {
      await this.issueRepo.assertAssignableAgent(existing.companyId, updateFields.assigneeAgentId);
    }
    if (updateFields.assigneeUserId) {
      await this.issueRepo.assertAssignableUser(existing.companyId, updateFields.assigneeUserId);
    }

    // Apply status side effects
    applyStatusSideEffects(updateFields.status, existing, patch);

    // Clear checkout on assignee change
    const assigneeChanged =
      (updateFields.assigneeAgentId !== undefined && updateFields.assigneeAgentId !== existing.assigneeAgentId) ||
      (updateFields.assigneeUserId !== undefined && updateFields.assigneeUserId !== existing.assigneeUserId);
    if (assigneeChanged) {
      patch.checkoutRunId = null;
    }

    const issue = await this.issueRepo.updateInTransaction(resolvedId, existing.companyId, {
      patch,
      labelIds,
    });
    if (!issue) throw new NotFoundException('Issue not found');
    return issue;
  }

  async remove(id: string): Promise<Issue> {
    const resolvedId = await this.resolveId(id);
    const issue = await this.issueRepo.findById(resolvedId);
    if (!issue) throw new NotFoundException('Issue not found');
    const deleted = await this.issueRepo.delete(resolvedId);
    if (!deleted) throw new NotFoundException('Issue not found');
    return issue;
  }

  private async resolveId(idOrIdentifier: string): Promise<string> {
    if (/^[A-Z]+-\d+$/i.test(idOrIdentifier)) {
      const resolved = await this.resolveIdentifier(idOrIdentifier);
      return resolved ?? idOrIdentifier;
    }
    return idOrIdentifier;
  }

  private async resolveIdentifier(identifier: string): Promise<string | null> {
    if (!this.issueRepo.findByIdentifier) return null;
    const issue = await this.issueRepo.findByIdentifier(identifier);
    return issue?.id ?? null;
  }
}
