import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import { ACCESS_REPO, type IAccessRepository } from '../../../core/ports/access.repository.js';
import { APP_CONFIG, type Config } from '../../../config/index.js';
import type { Actor } from '../../../common/types/actor.types.js';
import type { Invite } from '../../../core/entities/invite.entity.js';
import type { JoinRequest } from '../../../core/entities/join-request.entity.js';
import {
  hashToken,
  createInviteToken,
  createClaimSecret,
  companyInviteExpiresAt,
  isInviteTokenHashCollisionError,
  INVITE_TOKEN_MAX_RETRIES,
  CLAIM_SECRET_TTL_MS,
  mergeInviteDefaults,
  toInviteSummaryResponse,
  buildInviteOnboardingManifest,
  toJoinRequestResponse,
  buildJoinDefaultsPayloadForAccept,
  mergeJoinDefaultsPayloadForReplay,
  canReplayOpenClawGatewayInviteAccept,
  normalizeAgentDefaultsForJoin,
  probeInviteResolutionTarget,
} from '../utils/index.js';

function isLocalImplicit(actor: Actor): boolean {
  return actor.type === 'board' && actor.source === 'local_implicit';
}

@Injectable()
export class InviteService {
  constructor(
    @Inject(ACCESS_REPO) private readonly repo: IAccessRepository,
    @Inject(APP_CONFIG) private readonly config: Config,
  ) {}

  /** Create a company invite with retry on token hash collision. */
  async createInvite(input: {
    companyId: string;
    allowedJoinTypes: string;
    defaultsPayload?: Record<string, unknown> | null;
    agentMessage?: string | null;
    invitedByUserId: string | null;
    baseUrl: string;
  }): Promise<{ invite: Invite; token: string; response: Record<string, unknown> }> {
    const normalizedAgentMessage = typeof input.agentMessage === 'string' ? input.agentMessage.trim() || null : null;
    const insertBase = {
      companyId: input.companyId,
      inviteType: 'company_join' as const,
      allowedJoinTypes: input.allowedJoinTypes,
      defaultsPayload: mergeInviteDefaults(input.defaultsPayload ?? null, normalizedAgentMessage),
      expiresAt: companyInviteExpiresAt(),
      invitedByUserId: input.invitedByUserId,
    };

    let token: string | null = null;
    let created: Invite | null = null;
    for (let attempt = 0; attempt < INVITE_TOKEN_MAX_RETRIES; attempt += 1) {
      const candidateToken = createInviteToken();
      try {
        created = await this.repo.createInvite({ ...insertBase, tokenHash: hashToken(candidateToken) });
        token = candidateToken;
        break;
      } catch (error) {
        if (!isInviteTokenHashCollisionError(error)) throw error;
      }
    }
    if (!token || !created) {
      throw new ConflictException('Failed to generate a unique invite token. Please retry.');
    }

    const inviteSummary = toInviteSummaryResponse(input.baseUrl, token, created);
    const response = {
      ...created,
      token,
      inviteUrl: `/invite/${token}`,
      onboardingTextPath: inviteSummary.onboardingTextPath,
      onboardingTextUrl: inviteSummary.onboardingTextUrl,
      inviteMessage: inviteSummary.inviteMessage,
    };
    return { invite: created, token, response };
  }

  /** Get invite summary by plaintext token. */
  async getInviteByToken(token: string, baseUrl: string) {
    const invite = await this.repo.findInviteByTokenHash(hashToken(token));
    if (!invite || invite.revokedAt || invite.acceptedAt || invite.expiresAt.getTime() <= Date.now()) {
      throw new NotFoundException('Invite not found');
    }
    return toInviteSummaryResponse(baseUrl, token, invite);
  }

  /** Get full onboarding manifest for an invite. */
  async getOnboardingManifest(token: string, baseUrl: string) {
    const invite = await this.repo.findInviteByTokenHash(hashToken(token));
    if (!invite || invite.revokedAt || invite.expiresAt.getTime() <= Date.now()) {
      throw new NotFoundException('Invite not found');
    }
    return buildInviteOnboardingManifest(baseUrl, token, invite, {
      deploymentMode: this.config.deploymentMode,
      deploymentExposure: this.config.deploymentExposure,
      bindHost: this.config.host,
      allowedHostnames: this.config.allowedHostnames,
    });
  }

  /** Revoke an invite by ID. */
  async revokeInvite(inviteId: string, actor: Actor) {
    const invite = await this.repo.findInviteById(inviteId);
    if (!invite) throw new NotFoundException('Invite not found');

    if (invite.inviteType === 'bootstrap_ceo') {
      this.assertInstanceAdmin(actor);
    }
    if (invite.acceptedAt) throw new ConflictException('Invite already consumed');
    if (invite.revokedAt) return invite;
    return this.repo.revokeInvite(inviteId);
  }

  /** Accept an invite — handles bootstrap CEO and company_join flows. */
  async acceptInvite(input: {
    token: string;
    body: Record<string, unknown>;
    actor: Actor;
    baseUrl: string;
    openClawAuthHeader?: string | null;
    openClawTokenHeader?: string | null;
    clientIp: string;
  }) {
    const invite = await this.repo.findInviteByTokenHash(hashToken(input.token));
    if (!invite || invite.revokedAt || invite.expiresAt.getTime() <= Date.now()) {
      throw new NotFoundException('Invite not found');
    }
    const inviteAlreadyAccepted = Boolean(invite.acceptedAt);

    // Bootstrap CEO flow
    if (invite.inviteType === 'bootstrap_ceo') {
      return this.handleBootstrapAccept(invite, input.body, input.actor, inviteAlreadyAccepted);
    }

    // Company join flow
    return this.handleCompanyJoinAccept(invite, input, inviteAlreadyAccepted);
  }

  private async handleBootstrapAccept(invite: Invite, body: Record<string, unknown>, actor: Actor, alreadyAccepted: boolean) {
    if (alreadyAccepted) throw new NotFoundException('Invite not found');
    if (body.requestType !== 'human') throw new BadRequestException('Bootstrap invite requires human request type');
    if (actor.type !== 'board' || (!actor.userId && !isLocalImplicit(actor))) {
      throw new UnauthorizedException('Authenticated user required for bootstrap acceptance');
    }
    const userId = actor.userId ?? 'local-board';
    const existingAdmin = await this.repo.isInstanceAdmin(userId);
    if (!existingAdmin) await this.repo.promoteInstanceAdmin(userId);
    await this.repo.markInviteAccepted(invite.id);
    return { status: 202, body: { inviteId: invite.id, inviteType: invite.inviteType, bootstrapAccepted: true, userId } };
  }

  private async handleCompanyJoinAccept(
    invite: Invite,
    input: { body: Record<string, unknown>; actor: Actor; baseUrl: string; openClawAuthHeader?: string | null; openClawTokenHeader?: string | null; clientIp: string; token: string },
    inviteAlreadyAccepted: boolean,
  ) {
    const requestType = input.body.requestType as 'human' | 'agent';
    const companyId = invite.companyId;
    if (!companyId) throw new ConflictException('Invite is missing company scope');

    if (invite.allowedJoinTypes !== 'both' && invite.allowedJoinTypes !== requestType) {
      throw new BadRequestException(`Invite does not allow ${requestType} joins`);
    }
    if (requestType === 'human' && input.actor.type !== 'board') {
      throw new UnauthorizedException('Human invite acceptance requires authenticated user');
    }
    if (requestType === 'human' && !input.actor.userId && !isLocalImplicit(input.actor)) {
      throw new UnauthorizedException('Authenticated user is required');
    }

    const existingJoinRequestForInvite = inviteAlreadyAccepted
      ? await this.repo.findJoinRequestByInviteId(invite.id)
      : null;

    if (requestType === 'agent' && !input.body.agentName) {
      if (!inviteAlreadyAccepted || !existingJoinRequestForInvite?.agentName) {
        throw new BadRequestException('agentName is required for agent join requests');
      }
    }

    const adapterType = (input.body.adapterType as string) ?? null;
    if (inviteAlreadyAccepted && !canReplayOpenClawGatewayInviteAccept({ requestType, adapterType, existingJoinRequest: existingJoinRequestForInvite })) {
      throw new NotFoundException('Invite not found');
    }
    const replayJoinRequestId = inviteAlreadyAccepted ? existingJoinRequestForInvite?.id ?? null : null;
    if (inviteAlreadyAccepted && !replayJoinRequestId) throw new ConflictException('Join request not found');

    // Normalize defaults
    const replayMergedDefaults = inviteAlreadyAccepted
      ? mergeJoinDefaultsPayloadForReplay(existingJoinRequestForInvite?.agentDefaultsPayload ?? null, input.body.agentDefaultsPayload ?? null)
      : input.body.agentDefaultsPayload ?? null;

    const gatewayDefaultsPayload = requestType === 'agent'
      ? buildJoinDefaultsPayloadForAccept({ adapterType, defaultsPayload: replayMergedDefaults, paperclipApiUrl: input.body.paperclipApiUrl ?? null, inboundOpenClawAuthHeader: input.openClawAuthHeader ?? null, inboundOpenClawTokenHeader: input.openClawTokenHeader ?? null })
      : null;

    const joinDefaults = requestType === 'agent'
      ? normalizeAgentDefaultsForJoin({ adapterType, defaultsPayload: gatewayDefaultsPayload, deploymentMode: this.config.deploymentMode, deploymentExposure: this.config.deploymentExposure, bindHost: this.config.host, allowedHostnames: this.config.allowedHostnames })
      : { normalized: null as Record<string, unknown> | null, diagnostics: [], fatalErrors: [] as string[] };

    if (requestType === 'agent' && joinDefaults.fatalErrors.length > 0) {
      throw new BadRequestException(joinDefaults.fatalErrors.join('; '));
    }

    const claimSecret = requestType === 'agent' && !inviteAlreadyAccepted ? createClaimSecret() : null;
    const claimSecretHash = claimSecret ? hashToken(claimSecret) : null;
    const claimSecretExpiresAt = claimSecret ? new Date(Date.now() + CLAIM_SECRET_TTL_MS) : null;

    let created: JoinRequest;
    if (!inviteAlreadyAccepted) {
      created = await this.repo.createJoinRequestInTransaction(invite.id, {
        companyId,
        requestType,
        status: 'pending_approval',
        requestIp: input.clientIp,
        requestingUserId: requestType === 'human' ? input.actor.userId ?? 'local-board' : null,
        requestEmailSnapshot: null,
        agentName: requestType === 'agent' ? (input.body.agentName as string) : null,
        adapterType: requestType === 'agent' ? adapterType : null,
        capabilities: requestType === 'agent' ? (input.body.capabilities as string) ?? null : null,
        agentDefaultsPayload: requestType === 'agent' ? joinDefaults.normalized : null,
        claimSecretHash,
        claimSecretExpiresAt,
      });
    } else {
      const updated = await this.repo.updateJoinRequest(replayJoinRequestId!, {
        requestIp: input.clientIp,
        agentName: requestType === 'agent' ? (input.body.agentName as string) ?? existingJoinRequestForInvite?.agentName ?? null : null,
        capabilities: requestType === 'agent' ? (input.body.capabilities as string) ?? existingJoinRequestForInvite?.capabilities ?? null : null,
        adapterType: requestType === 'agent' ? adapterType : null,
        agentDefaultsPayload: requestType === 'agent' ? joinDefaults.normalized : null,
      });
      if (!updated) throw new ConflictException('Join request not found');
      created = updated;
    }

    const response = toJoinRequestResponse(created);
    if (claimSecret) {
      const onboardingManifest = buildInviteOnboardingManifest(input.baseUrl, input.token, invite, {
        deploymentMode: this.config.deploymentMode,
        deploymentExposure: this.config.deploymentExposure,
        bindHost: this.config.host,
        allowedHostnames: this.config.allowedHostnames,
      });
      return {
        status: 202,
        body: { ...response, claimSecret, claimApiKeyPath: `/api/join-requests/${created.id}/claim-api-key`, onboarding: onboardingManifest.onboarding, diagnostics: joinDefaults.diagnostics },
      };
    }
    return {
      status: 202,
      body: { ...response, ...(joinDefaults.diagnostics.length > 0 ? { diagnostics: joinDefaults.diagnostics } : {}) },
    };
  }

  /** Probe a URL to test invite resolution without consuming the invite. */
  async testResolution(token: string, rawUrl: string, rawTimeoutMs?: string) {
    const invite = await this.repo.findInviteByTokenHash(hashToken(token));
    if (!invite || invite.revokedAt || invite.expiresAt.getTime() <= Date.now()) {
      throw new NotFoundException('Invite not found');
    }

    if (!rawUrl) throw new BadRequestException('url query parameter is required');
    let target: URL;
    try {
      target = new URL(rawUrl);
    } catch {
      throw new BadRequestException('url must be an absolute http(s) URL');
    }
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
      throw new BadRequestException('url must use http or https');
    }

    const parsedTimeoutMs = typeof rawTimeoutMs === 'string' ? Number(rawTimeoutMs) : NaN;
    const timeoutMs = Number.isFinite(parsedTimeoutMs)
      ? Math.max(1000, Math.min(15000, Math.floor(parsedTimeoutMs)))
      : 5000;

    const probe = await probeInviteResolutionTarget(target, timeoutMs);
    return {
      inviteId: invite.id,
      testResolutionPath: `/api/invites/${token}/test-resolution`,
      requestedUrl: target.toString(),
      timeoutMs,
      ...probe,
    };
  }

  private assertInstanceAdmin(actor: Actor): void {
    if (actor.type !== 'board') throw new UnauthorizedException();
    if (isLocalImplicit(actor)) return;
    if (!actor.isInstanceAdmin) throw new ForbiddenException('Instance admin required');
  }
}
