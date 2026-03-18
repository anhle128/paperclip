import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Res,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import type { Response } from 'express';

import { BoardMutationGuard } from '../../common/guards/board-mutation.guard.js';
import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/index.js';
import type { Actor } from '../../common/types/actor.types.js';
import { CompaniesService } from './companies.service.js';
import { createCompanySchema, type CreateCompanyDto } from './dto/create-company.dto.js';
import { updateCompanySchema, type UpdateCompanyDto } from './dto/update-company.dto.js';

@Controller()
export class CompaniesController {
  constructor(@Inject(CompaniesService) private readonly companiesService: CompaniesService) {}

  @Get('companies')
  @UseGuards(BoardMutationGuard)
  list(@CurrentActor() actor: Actor) {
    return this.companiesService.list(actor);
  }

  @Get('companies/stats')
  @UseGuards(BoardMutationGuard)
  stats(@CurrentActor() actor: Actor) {
    return this.companiesService.stats(actor);
  }

  /** Common malformed path when companyId is empty in "/api/companies/{companyId}/issues". */
  @Get('companies/issues')
  missingCompanyId(@Res() res: Response) {
    res.status(400).json({ error: 'Missing companyId in path. Use /api/companies/{companyId}/issues.' });
  }

  @Get('companies/:companyId')
  @UseGuards(BoardMutationGuard)
  getById(@Param('companyId') companyId: string) {
    return this.companiesService.getById(companyId);
  }

  @Post('companies')
  @UseGuards(BoardMutationGuard)
  @UsePipes(new ZodValidationPipe(createCompanySchema))
  async create(
    @Body() dto: CreateCompanyDto,
    @CurrentActor() actor: Actor,
    @Res() res: Response,
  ) {
    const company = await this.companiesService.create(dto, actor);
    res.status(201).json(company);
  }

  @Patch('companies/:companyId')
  @UseGuards(BoardMutationGuard)
  @UsePipes(new ZodValidationPipe(updateCompanySchema))
  update(
    @Param('companyId') companyId: string,
    @Body() dto: UpdateCompanyDto,
  ) {
    return this.companiesService.update(companyId, dto);
  }

  @Post('companies/:companyId/archive')
  @UseGuards(BoardMutationGuard)
  archive(@Param('companyId') companyId: string) {
    return this.companiesService.archive(companyId);
  }

  @Delete('companies/:companyId')
  @UseGuards(BoardMutationGuard)
  remove(@Param('companyId') companyId: string) {
    return this.companiesService.remove(companyId);
  }
}
