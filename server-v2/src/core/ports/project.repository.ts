import type { Project } from '../entities/project.entity.js';

export const PROJECT_REPO = Symbol('PROJECT_REPO');

export interface IProjectRepository {
  findByCompany(companyId: string): Promise<Project[]>;
  findById(id: string): Promise<Project | null>;
  create(data: Omit<Project, 'id' | 'createdAt' | 'updatedAt'>): Promise<Project>;
  update(id: string, data: Partial<Project>): Promise<Project | null>;
  delete(id: string): Promise<boolean>;
}
