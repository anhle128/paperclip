import {
  Body,
  Controller,
  ForbiddenException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';

import { CompanyMemberGuard } from '../../common/guards/company-member.guard.js';
import { BoardMutationGuard } from '../../common/guards/board-mutation.guard.js';
import { ZodValidationPipe } from '../../common/pipes/index.js';
import { REQUEST_ACTOR_KEY, type Actor } from '../../common/types/index.js';
import { CompaniesPortabilityService } from './companies-portability.service.js';
import { CompaniesPortabilityImportService } from './companies-portability-import.service.js';
import {
  companyPortabilityExportSchema,
  type CompanyPortabilityExportDto,
} from './dto/company-portability-export.dto.js';
import {
  companyPortabilityPreviewSchema,
  companyPortabilityImportSchema,
  type CompanyPortabilityPreviewDto,
  type CompanyPortabilityImportDto,
} from './dto/company-portability-import.dto.js';

@Controller()
export class CompaniesPortabilityController {
  constructor(
    private readonly portabilityService: CompaniesPortabilityService,
    private readonly importService: CompaniesPortabilityImportService,
  ) {}

  @Post('companies/:companyId/export')
  @UseGuards(CompanyMemberGuard)
  exportBundle(
    @Param('companyId') companyId: string,
    @Body(new ZodValidationPipe(companyPortabilityExportSchema)) dto: CompanyPortabilityExportDto,
  ) {
    return this.portabilityService.exportBundle(companyId, dto);
  }

  @Post('companies/import/preview')
  previewImport(
    @Req() req: Request,
    @Body(new ZodValidationPipe(companyPortabilityPreviewSchema)) dto: CompanyPortabilityPreviewDto,
  ) {
    const actor = (req as unknown as Record<string, unknown>)[REQUEST_ACTOR_KEY] as Actor;
    if (dto.target.mode === 'existing_company') {
      CompanyMemberGuard.assertCompanyAccess(actor, dto.target.companyId);
    } else if (actor.type !== 'board') {
      throw new ForbiddenException('Only board can create new companies via import');
    }
    return this.importService.previewImport(dto);
  }

  @Post('companies/import')
  async importBundle(
    @Req() req: Request,
    @Body(new ZodValidationPipe(companyPortabilityImportSchema)) dto: CompanyPortabilityImportDto,
  ) {
    const actor = (req as unknown as Record<string, unknown>)[REQUEST_ACTOR_KEY] as Actor;
    if (dto.target.mode === 'existing_company') {
      CompanyMemberGuard.assertCompanyAccess(actor, dto.target.companyId);
    } else if (actor.type !== 'board') {
      throw new ForbiddenException('Only board can create new companies via import');
    }
    return this.importService.importBundle(dto, actor);
  }
}
