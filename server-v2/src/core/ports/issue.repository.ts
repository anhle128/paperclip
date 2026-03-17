import type { Issue } from '../entities/issue.entity.js';

export const ISSUE_REPO = Symbol('ISSUE_REPO');

export interface IssueListFilters {
  status?: string;
  assigneeAgentId?: string;
  assigneeUserId?: string;
  projectId?: string;
  parentId?: string;
  labelId?: string;
  q?: string;
}

export interface IIssueRepository {
  findByCompany(companyId: string, filters?: IssueListFilters): Promise<Issue[]>;
  findById(id: string): Promise<Issue | null>;
  findByIdentifier?(identifier: string): Promise<Issue | null>;
  create(data: Omit<Issue, 'id' | 'createdAt' | 'updatedAt'>): Promise<Issue>;
  update(id: string, data: Partial<Issue>): Promise<Issue | null>;
  delete(id: string): Promise<boolean>;
}
