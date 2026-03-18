/**
 * Adapted from server/src/__tests__/approvals-service.test.ts
 *
 * Tests NestJS ApprovalsService resolution idempotency using a mocked
 * IApprovalRepository. Verifies that concurrent/retry approve/reject
 * calls are handled gracefully.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Approval } from '../core/entities/approval.entity.js';
import type { IApprovalRepository } from '../core/ports/approval.repository.js';
import { ApprovalsService } from '../modules/approvals/approvals.service.js';

function createApproval(status: string): Approval {
  return {
    id: 'approval-1',
    companyId: 'company-1',
    type: 'hire_agent',
    status,
    payload: { agentId: 'agent-1' },
    requestedByAgentId: 'requester-1',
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

describe('ApprovalsService resolution idempotency', () => {
  let repo: ReturnType<typeof createMockRepo>;

  beforeEach(() => {
    vi.clearAllMocks();
    repo = createMockRepo();
  });

  it('treats repeated approve retries as no-ops after another worker resolves the approval', async () => {
    // First findById returns pending, updateWhereStatus returns null (lost race),
    // second findById returns approved (another worker won)
    const pending = createApproval('pending');
    const approved = createApproval('approved');
    (repo.findById as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(approved);
    (repo.updateWhereStatus as ReturnType<typeof vi.fn>).mockResolvedValue(null);

    const service = new ApprovalsService(repo as any);
    const result = await service.approve('approval-1', 'board', 'ship it');

    expect(result.applied).toBe(false);
    expect(result.approval.status).toBe('approved');
  });

  it('treats repeated reject retries as no-ops after another worker resolves the approval', async () => {
    const pending = createApproval('pending');
    const rejected = createApproval('rejected');
    (repo.findById as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(rejected);
    (repo.updateWhereStatus as ReturnType<typeof vi.fn>).mockResolvedValue(null);

    const service = new ApprovalsService(repo as any);
    const result = await service.reject('approval-1', 'board', 'not now');

    expect(result.applied).toBe(false);
    expect(result.approval.status).toBe('rejected');
  });

  it('still performs side effects when the resolution update is newly applied', async () => {
    const pending = createApproval('pending');
    const approved = createApproval('approved');
    (repo.findById as ReturnType<typeof vi.fn>).mockResolvedValue(pending);
    (repo.updateWhereStatus as ReturnType<typeof vi.fn>).mockResolvedValue(approved);

    const service = new ApprovalsService(repo as any);
    const result = await service.approve('approval-1', 'board', 'ship it');

    expect(result.applied).toBe(true);
    expect(result.approval.status).toBe('approved');
  });
});
