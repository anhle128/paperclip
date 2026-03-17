import type { Cost } from '../entities/cost.entity.js';

export const COST_REPO = Symbol('COST_REPO');

export interface ICostRepository {
  findByCompany(companyId: string): Promise<Cost[]>;
  findById(id: string): Promise<Cost | null>;
  create(data: Omit<Cost, 'id' | 'createdAt'>): Promise<Cost>;
}
