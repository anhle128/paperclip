/**
 * Adapted from server/src/__tests__/activity-routes.test.ts
 *
 * Tests that the ActivityService resolves issue identifiers (e.g. PAP-475)
 * before loading runs, matching old server behavior.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { IActivityRepository } from '../core/ports/activity.repository.js';
import type { IIssueRepository } from '../core/ports/issue.repository.js';
import { ActivityService } from '../modules/activity/activity.service.js';

function createMockActivityRepo(): IActivityRepository {
  return {
    list: vi.fn(),
    forIssue: vi.fn(),
    runsForIssue: vi.fn(),
    issuesForRun: vi.fn(),
    create: vi.fn(),
  };
}

function createMockIssueRepo(): Partial<IIssueRepository> {
  return {
    findById: vi.fn(),
    findByIdentifier: vi.fn(),
  };
}

describe('activity routes (NestJS)', () => {
  let service: ActivityService;
  let activityRepo: ReturnType<typeof createMockActivityRepo>;
  let issueRepo: ReturnType<typeof createMockIssueRepo>;

  beforeEach(() => {
    vi.clearAllMocks();
    activityRepo = createMockActivityRepo();
    issueRepo = createMockIssueRepo();
    service = new ActivityService(activityRepo as any, issueRepo as any);
  });

  it('resolves issue identifiers before loading runs', async () => {
    (issueRepo.findByIdentifier as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'issue-uuid-1',
      companyId: 'company-1',
    });
    (activityRepo.runsForIssue as ReturnType<typeof vi.fn>).mockResolvedValue([
      { runId: 'run-1' },
    ]);

    const result = await service.runsForIssue('PAP-475');

    expect(issueRepo.findByIdentifier).toHaveBeenCalledWith('PAP-475');
    expect(issueRepo.findById).not.toHaveBeenCalled();
    expect(activityRepo.runsForIssue).toHaveBeenCalledWith('company-1', 'issue-uuid-1');
    expect(result.runs).toEqual([{ runId: 'run-1' }]);
  });
});
