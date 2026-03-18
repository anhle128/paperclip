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
  NotFoundException,
} from '@nestjs/common';
import type { Response } from 'express';

import { BoardMutationGuard } from '../../common/guards/board-mutation.guard.js';
import { CompanyMemberGuard } from '../../common/guards/company-member.guard.js';
import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/index.js';
import type { Actor } from '../../common/types/actor.types.js';
import { SecretsService } from './secrets.service.js';
import {
  createSecretSchema,
  type CreateSecretDto,
  rotateSecretSchema,
  type RotateSecretDto,
  updateSecretSchema,
  type UpdateSecretDto,
} from './dto/index.js';

@Controller()
export class SecretsController {
  constructor(@Inject(SecretsService) private readonly secretsService: SecretsService) {}

  @Get('companies/:companyId/secret-providers')
  @UseGuards(BoardMutationGuard, CompanyMemberGuard)
  listProviders(
    @Param('companyId') _companyId: string,
  ) {
    return this.secretsService.listProviders();
  }

  @Get('companies/:companyId/secrets')
  @UseGuards(BoardMutationGuard, CompanyMemberGuard)
  list(
    @Param('companyId') companyId: string,
  ) {
    return this.secretsService.list(companyId);
  }

  @Post('companies/:companyId/secrets')
  @UseGuards(BoardMutationGuard, CompanyMemberGuard)
  @UsePipes(new ZodValidationPipe(createSecretSchema))
  async create(
    @Param('companyId') companyId: string,
    @Body() dto: CreateSecretDto,
    @CurrentActor() actor: Actor,
    @Res() res: Response,
  ) {
    const created = await this.secretsService.create(companyId, dto, actor);
    res.status(201).json(created);
  }

  @Post('secrets/:id/rotate')
  @UseGuards(BoardMutationGuard)
  @UsePipes(new ZodValidationPipe(rotateSecretSchema))
  async rotate(
    @Param('id') id: string,
    @Body() dto: RotateSecretDto,
    @CurrentActor() actor: Actor,
  ) {
    const existing = await this.secretsService.getById(id);
    if (!existing) throw new NotFoundException('Secret not found');
    CompanyMemberGuard.assertCompanyAccess(actor, existing.companyId);
    return this.secretsService.rotate(id, dto, actor);
  }

  @Patch('secrets/:id')
  @UseGuards(BoardMutationGuard)
  @UsePipes(new ZodValidationPipe(updateSecretSchema))
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateSecretDto,
    @CurrentActor() actor: Actor,
  ) {
    const existing = await this.secretsService.getById(id);
    if (!existing) throw new NotFoundException('Secret not found');
    CompanyMemberGuard.assertCompanyAccess(actor, existing.companyId);
    return this.secretsService.update(id, dto);
  }

  @Delete('secrets/:id')
  @UseGuards(BoardMutationGuard)
  async remove(
    @Param('id') id: string,
    @CurrentActor() actor: Actor,
  ) {
    const existing = await this.secretsService.getById(id);
    if (!existing) throw new NotFoundException('Secret not found');
    CompanyMemberGuard.assertCompanyAccess(actor, existing.companyId);
    await this.secretsService.remove(id);
    return { ok: true };
  }
}
