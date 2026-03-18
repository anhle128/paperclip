import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { CompanyMemberGuard } from '../../common/guards/company-member.guard.js';
import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/index.js';
import type { Actor } from '../../common/types/actor.types.js';
import { InviteService } from './services/invite.service.js';
import { BoardClaimService } from './services/board-claim.service.js';
import { createCompanyInviteSchema, createOpenClawInvitePromptSchema, acceptInviteSchema } from './dto/index.js';
import { requestBaseUrl, requestIp } from './utils/index.js';
import { SkillsService } from './services/skills.service.js';

@Controller()
export class AccessController {
  constructor(
    @Inject(InviteService) private readonly inviteService: InviteService,
    @Inject(SkillsService) private readonly skillsService: SkillsService,
    @Inject(BoardClaimService) private readonly boardClaimService: BoardClaimService,
  ) {}

  // ── Skills routes (public, no auth) ──────────────────────────────

  @Public()
  @Get('skills/index')
  listSkills() {
    return this.skillsService.listSkills();
  }

  @Public()
  @Get('skills/:skillName')
  getSkill(@Param('skillName') skillName: string, @Res() res: Response) {
    const markdown = this.skillsService.getSkillMarkdown(skillName);
    res.type('text/markdown').send(markdown);
  }

  // ── Invite creation ──────────────────────────────────────────────

  @Post('companies/:companyId/invites')
  @UseGuards(CompanyMemberGuard)
  @UsePipes(new ZodValidationPipe(createCompanyInviteSchema))
  async createInvite(
    @Param('companyId') companyId: string,
    @Body() body: { allowedJoinTypes: string; defaultsPayload?: Record<string, unknown> | null; agentMessage?: string | null },
    @CurrentActor() actor: Actor,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const result = await this.inviteService.createInvite({
      companyId,
      allowedJoinTypes: body.allowedJoinTypes,
      defaultsPayload: body.defaultsPayload ?? null,
      agentMessage: body.agentMessage ?? null,
      invitedByUserId: actor.userId ?? null,
      baseUrl: requestBaseUrl(req),
    });
    res.status(201).json(result.response);
  }

  @Post('companies/:companyId/openclaw/invite-prompt')
  @UseGuards(CompanyMemberGuard)
  @UsePipes(new ZodValidationPipe(createOpenClawInvitePromptSchema))
  async createOpenClawInvitePrompt(
    @Param('companyId') companyId: string,
    @Body() body: { agentMessage?: string | null },
    @CurrentActor() actor: Actor,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const result = await this.inviteService.createInvite({
      companyId,
      allowedJoinTypes: 'agent',
      defaultsPayload: null,
      agentMessage: body.agentMessage ?? null,
      invitedByUserId: actor.userId ?? null,
      baseUrl: requestBaseUrl(req),
    });
    res.status(201).json(result.response);
  }

  // ── Invite lookup ────────────────────────────────────────────────

  @Public()
  @Get('invites/:token')
  async getInvite(@Param('token') token: string, @Req() req: Request) {
    return this.inviteService.getInviteByToken(token.trim(), requestBaseUrl(req));
  }

  @Public()
  @Get('invites/:token/test-resolution')
  async testResolution(
    @Param('token') token: string,
    @Query('url') url: string,
    @Query('timeoutMs') timeoutMs: string | undefined,
  ) {
    return this.inviteService.testResolution(token.trim(), url?.trim() ?? '', timeoutMs);
  }

  @Public()
  @Get('invites/:token/onboarding')
  async getOnboarding(@Param('token') token: string, @Req() req: Request) {
    return this.inviteService.getOnboardingManifest(token.trim(), requestBaseUrl(req));
  }

  @Public()
  @Get('invites/:token/onboarding.txt')
  async getOnboardingText(@Param('token') token: string, @Req() req: Request, @Res() res: Response) {
    const manifest = await this.inviteService.getOnboardingManifest(token.trim(), requestBaseUrl(req));
    // Return the manifest as JSON (text document generation is a future enhancement)
    res.type('text/plain; charset=utf-8').json(manifest);
  }

  // ── Invite acceptance ────────────────────────────────────────────

  @Public()
  @Post('invites/:token/accept')
  @UsePipes(new ZodValidationPipe(acceptInviteSchema))
  async acceptInvite(
    @Param('token') token: string,
    @Body() body: Record<string, unknown>,
    @CurrentActor() actor: Actor,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const result = await this.inviteService.acceptInvite({
      token: token.trim(),
      body,
      actor,
      baseUrl: requestBaseUrl(req),
      openClawAuthHeader: req.header('x-openclaw-auth') ?? null,
      openClawTokenHeader: req.header('x-openclaw-token') ?? null,
      clientIp: requestIp(req),
    });
    res.status(result.status).json(result.body);
  }

  // ── Invite revocation ────────────────────────────────────────────

  @Post('invites/:inviteId/revoke')
  async revokeInvite(
    @Param('inviteId') inviteId: string,
    @CurrentActor() actor: Actor,
  ) {
    return this.inviteService.revokeInvite(inviteId, actor);
  }

  // ── Board claim ────────────────────────────────────────────────

  @Public()
  @Get('board-claim/:token')
  inspectBoardClaim(
    @Param('token') token: string,
    @Query('code') code: string | undefined,
  ) {
    return this.boardClaimService.inspect(token.trim(), code?.trim());
  }

  @Post('board-claim/:token/claim')
  async claimBoard(
    @Param('token') token: string,
    @Body() body: { code?: string },
    @CurrentActor() actor: Actor,
    @Res() res: Response,
  ) {
    if (actor.type !== 'board' || actor.source !== 'session' || !actor.userId) {
      res.status(401).json({ error: 'Sign in before claiming board ownership' });
      return;
    }
    const code = typeof body.code === 'string' ? body.code.trim() : undefined;
    const result = await this.boardClaimService.claim(token.trim(), code, actor.userId);
    res.json(result);
  }
}
