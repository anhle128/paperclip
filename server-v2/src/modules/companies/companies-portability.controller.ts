import {
  Body,
  Controller,
  Param,
  Post,
  UseGuards,
  UsePipes,
} from '@nestjs/common';

import { CompanyMemberGuard } from '../../common/guards/company-member.guard.js';
import { ZodValidationPipe } from '../../common/pipes/index.js';
import { CompaniesPortabilityService } from './companies-portability.service.js';
import {
  companyPortabilityExportSchema,
  type CompanyPortabilityExportDto,
} from './dto/company-portability-export.dto.js';

@Controller()
export class CompaniesPortabilityController {
  constructor(private readonly portabilityService: CompaniesPortabilityService) {}

  @Post('companies/:companyId/export')
  @UseGuards(CompanyMemberGuard)
  @UsePipes(new ZodValidationPipe(companyPortabilityExportSchema))
  exportBundle(
    @Param('companyId') companyId: string,
    @Body() dto: CompanyPortabilityExportDto,
  ) {
    return this.portabilityService.exportBundle(companyId, dto);
  }
}
