import { Module } from '@nestjs/common';

import { ACCESS_REPO, AGENT_REPO, COMPANY_REPO } from '../../core/ports/index.js';
import { DrizzleAccessRepository, DrizzleAgentRepository, DrizzleCompanyRepository } from '../../infrastructure/database/index.js';
import { CompaniesController } from './companies.controller.js';
import { CompaniesPortabilityController } from './companies-portability.controller.js';
import { CompaniesService } from './companies.service.js';
import { CompaniesPortabilityService } from './companies-portability.service.js';
import { CompaniesPortabilityImportService } from './companies-portability-import.service.js';

@Module({
  controllers: [CompaniesController, CompaniesPortabilityController],
  providers: [
    CompaniesService,
    CompaniesPortabilityService,
    CompaniesPortabilityImportService,
    { provide: COMPANY_REPO, useClass: DrizzleCompanyRepository },
    { provide: AGENT_REPO, useClass: DrizzleAgentRepository },
    { provide: ACCESS_REPO, useClass: DrizzleAccessRepository },
  ],
  exports: [CompaniesService, CompaniesPortabilityService, CompaniesPortabilityImportService],
})
export class CompaniesModule {}
