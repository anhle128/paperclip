import type { Approval } from '../entities/approval.entity.js';

export const APPROVAL_REPO = Symbol('APPROVAL_REPO');

export interface ApprovalComment {
  id: string;
  companyId: string;
  approvalId: string;
  authorAgentId: string | null;
  authorUserId: string | null;
  body: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IApprovalRepository {
  findByCompany(companyId: string, status?: string): Promise<Approval[]>;
  findById(id: string): Promise<Approval | null>;
  create(companyId: string, data: Omit<Approval, 'id' | 'companyId' | 'createdAt'>): Promise<Approval>;
  update(id: string, data: Partial<Omit<Approval, 'id' | 'companyId' | 'createdAt'>>): Promise<Approval | null>;
  /** Update only if status is in allowedStatuses; returns null if no row matched */
  updateWhereStatus(id: string, allowedStatuses: string[], data: Partial<Omit<Approval, 'id' | 'companyId' | 'createdAt'>>): Promise<Approval | null>;
  listComments(approvalId: string): Promise<ApprovalComment[]>;
  addComment(approvalId: string, companyId: string, body: string, actor: { agentId?: string; userId?: string }): Promise<ApprovalComment>;
  listIssuesForApproval(approvalId: string): Promise<Record<string, unknown>[]>;
  linkIssues(approvalId: string, companyId: string, issueIds: string[], actor: { agentId?: string | null; userId?: string | null }): Promise<void>;
}
