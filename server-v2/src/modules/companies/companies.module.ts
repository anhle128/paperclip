import { Module } from '@nestjs/common';

import { COMPANY_REPO } from '../../core/ports/index.js';
import { DrizzleCompanyRepository } from '../../infrastructure/database/index.js';
import { CompaniesController } from './companies.controller.js';
import { CompaniesService } from './companies.service.js';

@Module({
  controllers: [CompaniesController],
  providers: [
    CompaniesService,
    { provide: COMPANY_REPO, useClass: DrizzleCompanyRepository },
  ],
  exports: [CompaniesService],
})
export class CompaniesModule {}
