import { Module } from '@nestjs/common';

import { AGENT_REPO, COMPANY_REPO } from '../../core/ports/index.js';
import { DrizzleAgentRepository, DrizzleCompanyRepository } from '../../infrastructure/database/index.js';
import { CompaniesController } from './companies.controller.js';
import { CompaniesPortabilityController } from './companies-portability.controller.js';
import { CompaniesService } from './companies.service.js';
import { CompaniesPortabilityService } from './companies-portability.service.js';

@Module({
  controllers: [CompaniesController, CompaniesPortabilityController],
  providers: [
    CompaniesService,
    CompaniesPortabilityService,
    { provide: COMPANY_REPO, useClass: DrizzleCompanyRepository },
    { provide: AGENT_REPO, useClass: DrizzleAgentRepository },
  ],
  exports: [CompaniesService, CompaniesPortabilityService],
})
export class CompaniesModule {}
