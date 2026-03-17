import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import type { Response } from 'express';

import { CompanyMemberGuard } from '../../common/guards/company-member.guard.js';
import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/index.js';
import type { Actor } from '../../common/types/actor.types.js';
import { MembershipService } from './services/membership.service.js';
import {
  listJoinRequestsQuerySchema,
  claimJoinRequestApiKeySchema,
  updateMemberPermissionsSchema,
} from './dto/index.js';

@Controller()
export class AccessMembershipController {
  constructor(private readonly membershipService: MembershipService) {}

  // ── Join request management ────────────────────────────────────────

  @Get('companies/:companyId/join-requests')
  @UseGuards(CompanyMemberGuard)
  async listJoinRequests(
    @Param('companyId') companyId: string,
    @Query() query: Record<string, string>,
    @CurrentActor() actor: Actor,
  ) {
    const parsed = listJoinRequestsQuerySchema.parse(query);
    return this.membershipService.listJoinRequests(companyId, actor, parsed);
  }

  @Post('companies/:companyId/join-requests/:requestId/approve')
  @UseGuards(CompanyMemberGuard)
  async approveJoinRequest(
    @Param('companyId') companyId: string,
    @Param('requestId') requestId: string,
    @CurrentActor() actor: Actor,
  ) {
    return this.membershipService.approveJoinRequest(companyId, requestId, actor);
  }

  @Post('companies/:companyId/join-requests/:requestId/reject')
  @UseGuards(CompanyMemberGuard)
  async rejectJoinRequest(
    @Param('companyId') companyId: string,
    @Param('requestId') requestId: string,
    @CurrentActor() actor: Actor,
  ) {
    return this.membershipService.rejectJoinRequest(companyId, requestId, actor);
  }

  @Public()
  @Post('join-requests/:requestId/claim-api-key')
  @UsePipes(new ZodValidationPipe(claimJoinRequestApiKeySchema))
  async claimApiKey(
    @Param('requestId') requestId: string,
    @Body() body: { claimSecret: string },
    @Res() res: Response,
  ) {
    const result = await this.membershipService.claimApiKey(requestId, body.claimSecret);
    res.status(201).json(result);
  }

  // ── Member management ──────────────────────────────────────────────

  @Get('companies/:companyId/members')
  @UseGuards(CompanyMemberGuard)
  async listMembers(
    @Param('companyId') companyId: string,
    @CurrentActor() actor: Actor,
  ) {
    return this.membershipService.listMembers(companyId, actor);
  }

  @Patch('companies/:companyId/members/:memberId/permissions')
  @UseGuards(CompanyMemberGuard)
  @UsePipes(new ZodValidationPipe(updateMemberPermissionsSchema))
  async updateMemberPermissions(
    @Param('companyId') companyId: string,
    @Param('memberId') memberId: string,
    @Body() body: { grants: Array<{ permissionKey: string; scope?: Record<string, unknown> | null }> },
    @CurrentActor() actor: Actor,
  ) {
    return this.membershipService.updateMemberPermissions(companyId, memberId, body.grants ?? [], actor);
  }
}
