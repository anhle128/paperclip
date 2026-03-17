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

export interface IssueCreateTransactionData {
  companyId: string;
  issueData: Omit<Issue, 'id' | 'createdAt' | 'updatedAt' | 'issueNumber' | 'identifier'>;
  labelIds?: string[];
}

export interface IssueUpdateTransactionData {
  patch: Partial<Issue>;
  labelIds?: string[];
}

export interface IssueAttachment {
  id: string;
  companyId: string;
  issueId: string;
  issueCommentId: string | null;
  assetId: string;
  provider: string;
  objectKey: string;
  contentType: string;
  byteSize: number;
  sha256: string;
  originalFilename: string | null;
  createdByAgentId: string | null;
  createdByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateAttachmentInput {
  issueId: string;
  issueCommentId?: string | null;
  provider: string;
  objectKey: string;
  contentType: string;
  byteSize: number;
  sha256: string;
  originalFilename?: string | null;
  createdByAgentId?: string | null;
  createdByUserId?: string | null;
}

export interface IIssueRepository {
  findByCompany(companyId: string, filters?: IssueListFilters): Promise<Issue[]>;
  findById(id: string): Promise<Issue | null>;
  findByIdentifier?(identifier: string): Promise<Issue | null>;
  create(data: Omit<Issue, 'id' | 'createdAt' | 'updatedAt'>): Promise<Issue>;
  update(id: string, data: Partial<Issue>): Promise<Issue | null>;
  delete(id: string): Promise<boolean>;

  /** Transactional create: generates issue number, resolves goal, syncs labels */
  createInTransaction(data: IssueCreateTransactionData): Promise<Issue>;

  /** Transactional update: resolves goal, syncs labels */
  updateInTransaction(id: string, companyId: string, data: IssueUpdateTransactionData): Promise<Issue | null>;

  /** Validate agent is assignable (exists, same company, not pending_approval/terminated) */
  assertAssignableAgent(companyId: string, agentId: string): Promise<void>;

  /** Validate user is an active company member */
  assertAssignableUser(companyId: string, userId: string): Promise<void>;

  /** Get default company goal for fallback */
  getDefaultCompanyGoal(companyId: string): Promise<{ id: string } | null>;

  /** Get project execution workspace policy */
  getProjectExecutionWorkspacePolicy(projectId: string, companyId: string): Promise<unknown>;

  /** Checkout: assign agent to issue with execution lock */
  checkout(id: string, agentId: string, expectedStatuses: string[], checkoutRunId: string | null): Promise<Issue>;

  /** Release: unassign agent and reset to todo */
  release(id: string, actorAgentId?: string, actorRunId?: string | null): Promise<Issue | null>;

  /** List attachments for an issue */
  listAttachments(issueId: string): Promise<IssueAttachment[]>;

  /** Get single attachment by ID */
  getAttachmentById(id: string): Promise<IssueAttachment | null>;

  /** Create attachment (asset + join row) in a transaction */
  createAttachment(input: CreateAttachmentInput): Promise<IssueAttachment>;

  /** Remove attachment and its asset in a transaction */
  removeAttachment(id: string): Promise<IssueAttachment | null>;
}
