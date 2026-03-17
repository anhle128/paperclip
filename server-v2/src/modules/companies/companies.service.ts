import { Inject, Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';

import { COMPANY_REPO, type ICompanyRepository, type EnrichedCompany, type CompanyStats } from '../../core/ports/company.repository.js';
import type { Actor } from '../../common/types/actor.types.js';
import type { CreateCompanyDto } from './dto/create-company.dto.js';
import type { UpdateCompanyDto } from './dto/update-company.dto.js';

@Injectable()
export class CompaniesService {
  constructor(
    @Inject(COMPANY_REPO) private readonly companyRepo: ICompanyRepository,
  ) {}

  async list(actor: Actor): Promise<EnrichedCompany[]> {
    const all = await this.companyRepo.findAll();
    if (actor.source === 'local_implicit' || actor.isInstanceAdmin) return all;
    const allowed = new Set(actor.companyIds ?? []);
    return all.filter((c) => allowed.has(c.id));
  }

  async stats(actor: Actor): Promise<CompanyStats> {
    const allStats = await this.companyRepo.stats();
    if (actor.source === 'local_implicit' || actor.isInstanceAdmin) return allStats;
    const allowed = new Set(actor.companyIds ?? []);
    return Object.fromEntries(Object.entries(allStats).filter(([id]) => allowed.has(id)));
  }

  async getById(id: string): Promise<EnrichedCompany> {
    const company = await this.companyRepo.findById(id);
    if (!company) throw new NotFoundException('Company not found');
    return company;
  }

  async create(dto: CreateCompanyDto, actor: Actor): Promise<EnrichedCompany> {
    if (!(actor.source === 'local_implicit' || actor.isInstanceAdmin)) {
      throw new ForbiddenException('Instance admin required');
    }
    return this.companyRepo.create(dto);
  }

  async update(id: string, dto: UpdateCompanyDto): Promise<EnrichedCompany> {
    const company = await this.companyRepo.update(id, dto);
    if (!company) throw new NotFoundException('Company not found');
    return company;
  }

  async archive(id: string): Promise<EnrichedCompany> {
    const company = await this.companyRepo.archive(id);
    if (!company) throw new NotFoundException('Company not found');
    return company;
  }

  async remove(id: string): Promise<{ ok: true }> {
    const company = await this.companyRepo.remove(id);
    if (!company) throw new NotFoundException('Company not found');
    return { ok: true };
  }
}
