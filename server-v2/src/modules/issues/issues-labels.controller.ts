import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Res,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import type { Response } from 'express';

import { CompanyMemberGuard } from '../../common/guards/company-member.guard.js';
import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/index.js';
import type { Actor } from '../../common/types/actor.types.js';
import { IssuesLabelsService } from './issues-labels.service.js';
import { createIssueLabelSchema, type CreateIssueLabelDto } from './dto/create-issue-label.dto.js';

@Controller()
export class IssuesLabelsController {
  constructor(@Inject(IssuesLabelsService) private readonly labelsService: IssuesLabelsService) {}

  /** GET /companies/:companyId/labels — list all labels for a company */
  @Get('companies/:companyId/labels')
  @UseGuards(CompanyMemberGuard)
  listLabels(@Param('companyId') companyId: string) {
    return this.labelsService.listLabels(companyId);
  }

  /** POST /companies/:companyId/labels — create a new label */
  @Post('companies/:companyId/labels')
  @UseGuards(CompanyMemberGuard)
  @UsePipes(new ZodValidationPipe(createIssueLabelSchema))
  async createLabel(
    @Param('companyId') companyId: string,
    @Body() dto: CreateIssueLabelDto,
    @CurrentActor() actor: Actor,
    @Res() res: Response,
  ) {
    const label = await this.labelsService.createLabel(companyId, dto, actor);
    res.status(201).json(label);
  }

  /** DELETE /labels/:labelId — delete a label */
  @Delete('labels/:labelId')
  async deleteLabel(
    @Param('labelId') labelId: string,
    @CurrentActor() actor: Actor,
  ) {
    // Fetch first for access check (matches old server flow)
    const existing = await this.labelsService.getLabelById(labelId);
    if (!existing) {
      throw new NotFoundException('Label not found');
    }
    CompanyMemberGuard.assertCompanyAccess(actor, existing.companyId);
    return this.labelsService.deleteLabel(labelId, actor);
  }
}
