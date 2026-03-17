import type { Activity } from '../entities/activity.entity.js';

export const ACTIVITY_REPO = Symbol('ACTIVITY_REPO');

export interface ActivityFilters {
  companyId: string;
  agentId?: string;
  entityType?: string;
  entityId?: string;
}

export interface RunSummary {
  runId: string;
  status: string | null;
  agentId: string | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
  invocationSource: string | null;
  usageJson: Record<string, unknown> | null;
  resultJson: Record<string, unknown> | null;
}

export interface IssueSummary {
  issueId: string;
  identifier: string | null;
  title: string;
  status: string;
  priority: string | null;
}

export interface IActivityRepository {
  list(filters: ActivityFilters): Promise<Activity[]>;
  forIssue(issueId: string): Promise<Activity[]>;
  runsForIssue(companyId: string, issueId: string): Promise<RunSummary[]>;
  issuesForRun(runId: string): Promise<IssueSummary[]>;
  create(data: Omit<Activity, 'id' | 'createdAt'>): Promise<Activity>;
}
