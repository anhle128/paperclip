import type { Issue } from '../entities/issue.entity.js';

export const ISSUE_REPO = Symbol('ISSUE_REPO');

export interface IIssueRepository {
  findByCompany(companyId: string): Promise<Issue[]>;
  findById(id: string): Promise<Issue | null>;
  findByIdentifier?(identifier: string): Promise<Issue | null>;
  create(data: Omit<Issue, 'id' | 'createdAt' | 'updatedAt'>): Promise<Issue>;
  update(id: string, data: Partial<Issue>): Promise<Issue | null>;
  delete(id: string): Promise<boolean>;
}
