import type { Company } from '../entities/company.entity.js';

export const COMPANY_REPO = Symbol('COMPANY_REPO');

export interface ICompanyRepository {
  findAll(): Promise<Company[]>;
  findById(id: string): Promise<Company | null>;
  create(data: Omit<Company, 'id' | 'createdAt' | 'updatedAt'>): Promise<Company>;
  update(id: string, data: Partial<Company>): Promise<Company | null>;
  delete(id: string): Promise<boolean>;
}
