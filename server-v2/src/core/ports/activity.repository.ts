import type { Activity } from '../entities/activity.entity.js';

export const ACTIVITY_REPO = Symbol('ACTIVITY_REPO');

export interface IActivityRepository {
  findByCompany(companyId: string, options?: { limit?: number; offset?: number }): Promise<Activity[]>;
  create(data: Omit<Activity, 'id' | 'createdAt'>): Promise<Activity>;
}
