import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import {
  ACTIVITY_REPO,
  type IActivityRepository,
  type ActivityFilters,
} from '../../core/ports/index.js';
import { ISSUE_REPO, type IIssueRepository } from '../../core/ports/index.js';
import type { Activity } from '../../core/entities/activity.entity.js';
import type { CreateActivityDto } from './dto/index.js';

@Injectable()
export class ActivityService {
  constructor(
    @Inject(ACTIVITY_REPO) private readonly activityRepo: IActivityRepository,
    @Inject(ISSUE_REPO) private readonly issueRepo: IIssueRepository,
  ) {}

  async list(filters: ActivityFilters): Promise<Activity[]> {
    return this.activityRepo.list(filters);
  }

  async create(companyId: string, dto: CreateActivityDto): Promise<Activity> {
    return this.activityRepo.create({
      companyId,
      actorType: dto.actorType,
      actorId: dto.actorId,
      action: dto.action,
      entityType: dto.entityType,
      entityId: dto.entityId,
      agentId: dto.agentId ?? null,
      runId: null,
      details: dto.details ?? null,
    });
  }

  async forIssue(issueIdOrRef: string): Promise<{ companyId: string; activity: Activity[] }> {
    const issue = await this.resolveIssue(issueIdOrRef);
    if (!issue) throw new NotFoundException('Issue not found');
    const activity = await this.activityRepo.forIssue(issue.id);
    return { companyId: issue.companyId, activity };
  }

  async runsForIssue(issueIdOrRef: string) {
    const issue = await this.resolveIssue(issueIdOrRef);
    if (!issue) throw new NotFoundException('Issue not found');
    const runs = await this.activityRepo.runsForIssue(issue.companyId, issue.id);
    return { companyId: issue.companyId, runs };
  }

  async issuesForRun(runId: string) {
    return this.activityRepo.issuesForRun(runId);
  }

  /** Resolve issue by short identifier (e.g. PROJ-123) or UUID */
  private async resolveIssue(rawId: string) {
    if (/^[A-Z]+-\d+$/i.test(rawId)) {
      return this.issueRepo.findByIdentifier?.(rawId) ?? null;
    }
    return this.issueRepo.findById(rawId);
  }
}
