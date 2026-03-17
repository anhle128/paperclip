import type { Goal } from '../entities/goal.entity.js';

export const GOAL_REPO = Symbol('GOAL_REPO');

export interface IGoalRepository {
  findByCompany(companyId: string): Promise<Goal[]>;
  findById(id: string): Promise<Goal | null>;
  create(data: Omit<Goal, 'id' | 'createdAt' | 'updatedAt'>): Promise<Goal>;
  update(id: string, data: Partial<Goal>): Promise<Goal | null>;
  delete(id: string): Promise<boolean>;
}
