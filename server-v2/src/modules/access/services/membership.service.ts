import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PERMISSION_KEYS } from '@paperclipai/shared';

import { ACCESS_REPO, type IAccessRepository, type GrantInput } from '../../../core/ports/access.repository.js';
import { AGENT_REPO, type IAgentRepository } from '../../../core/ports/agent.repository.js';
import { ACTIVITY_REPO, type IActivityRepository } from '../../../core/ports/activity.repository.js';
import type { Actor } from '../../../common/types/actor.types.js';
import type { JoinRequest } from '../../../core/entities/join-request.entity.js';
import { tokenHashesMatch, toJoinRequestResponse } from '../utils/index.js';
import { hashToken } from '../utils/invite-token.utils.js';

function isLocalImplicit(actor: Actor): boolean {
  return actor.type === 'board' && actor.source === 'local_implicit';
}

function resolveActorUserId(actor: Actor): string | null {
  return actor.userId ?? (isLocalImplicit(actor) ? 'local-board' : null);
}

/** Extract permission grants from invite defaults payload */
function grantsFromDefaults(
  defaultsPayload: Record<string, unknown> | null | undefined,
  key: 'human' | 'agent',
): GrantInput[] {
  if (!defaultsPayload || typeof defaultsPayload !== 'object') return [];
  const scoped = defaultsPayload[key];
  if (!scoped || typeof scoped !== 'object') return [];
  const grants = (scoped as Record<string, unknown>).grants;
  if (!Array.isArray(grants)) return [];
  const validPermissionKeys = new Set<string>(PERMISSION_KEYS);
  const result: GrantInput[] = [];
  for (const item of grants) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    if (typeof record.permissionKey !== 'string') continue;
    if (!validPermissionKeys.has(record.permissionKey)) continue;
    result.push({
      permissionKey: record.permissionKey,
      scope: record.scope && typeof record.scope === 'object' && !Array.isArray(record.scope)
        ? (record.scope as Record<string, unknown>)
        : null,
    });
  }
  return result;
}

/** Find CEO agent to be manager for newly joined agents */
function resolveJoinRequestAgentManagerId(
  candidates: Array<{ id: string; role: string; reportsTo: string | null }>,
): string | null {
  const ceoCandidates = candidates.filter((c) => c.role === 'ceo');
  if (ceoCandidates.length === 0) return null;
  const rootCeo = ceoCandidates.find((c) => c.reportsTo === null);
  return (rootCeo ?? ceoCandidates[0] ?? null)?.id ?? null;
}

@Injectable()
export class MembershipService {
  constructor(
    @Inject(ACCESS_REPO) private readonly repo: IAccessRepository,
    @Inject(AGENT_REPO) private readonly agentRepo: IAgentRepository,
    @Inject(ACTIVITY_REPO) private readonly activityRepo: IActivityRepository,
  ) {}

  /** List join requests for a company, optionally filtered by status/requestType */
  async listJoinRequests(
    companyId: string,
    actor: Actor,
    filters?: { status?: string; requestType?: string },
  ) {
    await this.assertCompanyPermission(actor, companyId, 'joins:approve');
    const all = await this.repo.listJoinRequestsByCompany(companyId);
    const filtered = all.filter((row) => {
      if (filters?.status && row.status !== filters.status) return false;
      if (filters?.requestType && row.requestType !== filters.requestType) return false;
      return true;
    });
    return filtered.map(toJoinRequestResponse);
  }

  /** Approve a pending join request — creates membership + agent if needed */
  async approveJoinRequest(companyId: string, requestId: string, actor: Actor) {
    await this.assertCompanyPermission(actor, companyId, 'joins:approve');

    const existing = await this.repo.findJoinRequestById(requestId);
    if (!existing || existing.companyId !== companyId) throw new NotFoundException('Join request not found');
    if (existing.status !== 'pending_approval') throw new ConflictException('Join request is not pending');

    const invite = await this.repo.findInviteById(existing.inviteId);
    if (!invite) throw new NotFoundException('Invite not found');

    let createdAgentId: string | null = existing.createdAgentId ?? null;
    const approvedByUserId = resolveActorUserId(actor);

    if (existing.requestType === 'human') {
      await this.approveHumanJoinRequest(companyId, existing, invite, actor);
    } else {
      createdAgentId = await this.approveAgentJoinRequest(companyId, existing, invite, actor);
    }

    const approved = await this.repo.approveJoinRequest(requestId, approvedByUserId, createdAgentId);

    await this.activityRepo.create({
      companyId,
      actorType: 'user',
      actorId: actor.userId ?? 'board',
      action: 'join.approved',
      entityType: 'join_request',
      entityId: requestId,
      agentId: null,
      runId: null,
      details: { requestType: existing.requestType, createdAgentId },
    });

    return toJoinRequestResponse(approved!);
  }

  /** Reject a pending join request */
  async rejectJoinRequest(companyId: string, requestId: string, actor: Actor) {
    await this.assertCompanyPermission(actor, companyId, 'joins:approve');

    const existing = await this.repo.findJoinRequestById(requestId);
    if (!existing || existing.companyId !== companyId) throw new NotFoundException('Join request not found');
    if (existing.status !== 'pending_approval') throw new ConflictException('Join request is not pending');

    const rejectedByUserId = resolveActorUserId(actor);
    const rejected = await this.repo.rejectJoinRequest(requestId, rejectedByUserId);

    await this.activityRepo.create({
      companyId,
      actorType: 'user',
      actorId: actor.userId ?? 'board',
      action: 'join.rejected',
      entityType: 'join_request',
      entityId: requestId,
      agentId: null,
      runId: null,
      details: { requestType: existing.requestType },
    });

    return toJoinRequestResponse(rejected!);
  }

  /** Claim API key for an approved agent join request using claim secret */
  async claimApiKey(requestId: string, claimSecret: string) {
    const presentedHash = hashToken(claimSecret);
    const joinRequest = await this.repo.findJoinRequestById(requestId);
    if (!joinRequest) throw new NotFoundException('Join request not found');
    if (joinRequest.requestType !== 'agent') throw new BadRequestException('Only agent join requests can claim API keys');
    if (joinRequest.status !== 'approved') throw new ConflictException('Join request must be approved before key claim');
    if (!joinRequest.createdAgentId) throw new ConflictException('Join request has no created agent');
    if (!joinRequest.claimSecretHash) throw new ConflictException('Join request is missing claim secret metadata');
    if (!tokenHashesMatch(joinRequest.claimSecretHash, presentedHash)) throw new ForbiddenException('Invalid claim secret');
    if (joinRequest.claimSecretExpiresAt && joinRequest.claimSecretExpiresAt.getTime() <= Date.now()) {
      throw new ConflictException('Claim secret expired');
    }
    if (joinRequest.claimSecretConsumedAt) throw new ConflictException('Claim secret already used');

    const existingKey = await this.repo.hasAgentApiKey(joinRequest.createdAgentId);
    if (existingKey) throw new ConflictException('API key already claimed');

    const consumed = await this.repo.consumeClaimSecret(requestId);
    if (!consumed) throw new ConflictException('Claim secret already used');

    const created = await this.repo.createAgentApiKey(joinRequest.createdAgentId, joinRequest.companyId, 'initial-join-key');

    await this.activityRepo.create({
      companyId: joinRequest.companyId,
      actorType: 'system',
      actorId: 'join-claim',
      action: 'agent_api_key.claimed',
      entityType: 'agent_api_key',
      entityId: created.id,
      agentId: null,
      runId: null,
      details: { agentId: joinRequest.createdAgentId, joinRequestId: requestId },
    });

    return { keyId: created.id, token: created.token, agentId: joinRequest.createdAgentId, createdAt: created.createdAt };
  }

  /** List all company members */
  async listMembers(companyId: string, actor: Actor) {
    await this.assertCompanyPermission(actor, companyId, 'users:manage_permissions');
    return this.repo.listMembers(companyId);
  }

  /** Update permissions for a specific member */
  async updateMemberPermissions(
    companyId: string,
    memberId: string,
    grants: GrantInput[],
    actor: Actor,
  ) {
    await this.assertCompanyPermission(actor, companyId, 'users:manage_permissions');
    const updated = await this.repo.setMemberPermissions(companyId, memberId, grants, actor.userId ?? null);
    if (!updated) throw new NotFoundException('Member not found');
    return updated;
  }

  // ── Private helpers ────────────────────────────────────────────────

  private async approveHumanJoinRequest(
    companyId: string,
    joinRequest: JoinRequest,
    invite: { defaultsPayload: Record<string, unknown> | null },
    actor: Actor,
  ) {
    if (!joinRequest.requestingUserId) throw new ConflictException('Join request missing user identity');
    await this.repo.ensureMembership(companyId, 'user', joinRequest.requestingUserId, 'member', 'active');
    const grants = grantsFromDefaults(invite.defaultsPayload, 'human');
    await this.repo.setPrincipalGrants(companyId, 'user', joinRequest.requestingUserId, grants, actor.userId ?? null);
  }

  private async approveAgentJoinRequest(
    companyId: string,
    joinRequest: JoinRequest,
    invite: { defaultsPayload: Record<string, unknown> | null },
    actor: Actor,
  ): Promise<string> {
    const existingAgents = await this.agentRepo.findByCompany(companyId);
    const managerId = resolveJoinRequestAgentManagerId(existingAgents);
    if (!managerId) throw new ConflictException('Join request cannot be approved because this company has no active CEO');

    const created = await this.agentRepo.create(companyId, {
      name: joinRequest.agentName ?? 'New Agent',
      role: 'general',
      title: null,
      status: 'idle',
      reportsTo: managerId,
      capabilities: joinRequest.capabilities ?? null,
      adapterType: joinRequest.adapterType ?? 'process',
      adapterConfig: joinRequest.agentDefaultsPayload && typeof joinRequest.agentDefaultsPayload === 'object'
        ? joinRequest.agentDefaultsPayload
        : {},
      runtimeConfig: {},
      budgetMonthlyCents: 0,
      spentMonthlyCents: 0,
      permissions: {},
      lastHeartbeatAt: null,
      metadata: null,
    });

    await this.repo.ensureMembership(companyId, 'agent', created.id, 'member', 'active');
    const grants = grantsFromDefaults(invite.defaultsPayload, 'agent');
    await this.repo.setPrincipalGrants(companyId, 'agent', created.id, grants, actor.userId ?? null);

    // TODO: notifyHireApproved — requires adapter bridge (US-029+)
    return created.id;
  }

  /** Check that actor has the given permission on a company */
  private async assertCompanyPermission(actor: Actor, companyId: string, permissionKey: string) {
    if (actor.type === 'none') throw new UnauthorizedException('Authentication required');

    if (actor.type === 'agent') {
      if (!actor.agentId) throw new ForbiddenException();
      const allowed = await this.repo.hasPermission(companyId, 'agent', actor.agentId, permissionKey);
      if (!allowed) throw new ForbiddenException('Permission denied');
      return;
    }

    if (actor.type !== 'board') throw new UnauthorizedException();
    if (isLocalImplicit(actor)) return;
    const allowed = await this.repo.canUser(companyId, actor.userId!, permissionKey);
    if (!allowed) throw new ForbiddenException('Permission denied');
  }
}
