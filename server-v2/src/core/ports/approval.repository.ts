import type { Approval } from '../entities/approval.entity.js';

export const APPROVAL_REPO = Symbol('APPROVAL_REPO');

export interface IApprovalRepository {
  findByCompany(companyId: string): Promise<Approval[]>;
  findById(id: string): Promise<Approval | null>;
  create(data: Omit<Approval, 'id' | 'createdAt' | 'updatedAt'>): Promise<Approval>;
  update(id: string, data: Partial<Approval>): Promise<Approval | null>;
}
