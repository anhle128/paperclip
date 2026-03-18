/**
 * Adapted from server/src/__tests__/approval-routes-idempotency.test.ts
 *
 * Tests the same idempotent retry behavior through server-v2's NestJS
 * ApprovalsService — approve/reject that's already resolved should not
 * re-trigger side effects (applied: false).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Approval } from '../core/entities/approval.entity.js';
import type { IApprovalRepository } from '../core/ports/approval.repository.js';
import { ApprovalsService } from '../modules/approvals/approvals.service.js';
import { APPROVAL_REPO } from '../core/ports/approval.repository.js';

function createApproval(status: string): Approval {
  return {
    id: 'approval-1',
    companyId: 'company-1',
    type: 'hire_agent',
    status,
    payload: {},
    requestedByAgentId: 'agent-1',
    requestedByUserId: null,
    decisionNote: null,
    decidedByUserId: null,
    decidedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function createMockRepo(): IApprovalRepository {
  return {
    findByCompany: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateWhereStatus: vi.fn(),
    listComments: vi.fn(),
    addComment: vi.fn(),
    listIssuesForApproval: vi.fn(),
    linkIssues: vi.fn(),
  };
}

describe('approval routes idempotent retries (NestJS)', () => {
  let service: ApprovalsService;
  let repo: ReturnType<typeof createMockRepo>;

  beforeEach(() => {
    repo = createMockRepo();
    service = new ApprovalsService(repo as any);
  });

  it('does not emit duplicate approval side effects when approve is already resolved', async () => {
    (repo.findById as ReturnType<typeof vi.fn>).mockResolvedValue(createApproval('approved'));

    const result = await service.approve('approval-1', 'board', 'ship it');

    expect(result.applied).toBe(false);
    expect(result.approval.status).toBe('approved');
    // updateWhereStatus should not be called since already approved
    expect(repo.updateWhereStatus).not.toHaveBeenCalled();
  });

  it('does not emit duplicate rejection logs when reject is already resolved', async () => {
    (repo.findById as ReturnType<typeof vi.fn>).mockResolvedValue(createApproval('rejected'));

    const result = await service.reject('approval-1', 'board', 'not now');

    expect(result.applied).toBe(false);
    expect(result.approval.status).toBe('rejected');
    expect(repo.updateWhereStatus).not.toHaveBeenCalled();
  });
});
