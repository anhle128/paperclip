import type { Company } from '../entities/company.entity.js';

export const COMPANY_REPO = Symbol('COMPANY_REPO');

/** Enriched company with logoUrl and hydrated spend. */
export interface EnrichedCompany extends Company {
  logoAssetId: string | null;
  logoUrl: string | null;
}

export interface CompanyStats {
  [companyId: string]: { agentCount: number; issueCount: number };
}

export interface ICompanyRepository {
  findAll(): Promise<EnrichedCompany[]>;
  findById(id: string): Promise<EnrichedCompany | null>;
  create(data: Partial<Company>): Promise<EnrichedCompany>;
  update(id: string, data: Partial<Company> & { logoAssetId?: string | null }): Promise<EnrichedCompany | null>;
  archive(id: string): Promise<EnrichedCompany | null>;
  remove(id: string): Promise<Company | null>;
  stats(): Promise<CompanyStats>;
}
