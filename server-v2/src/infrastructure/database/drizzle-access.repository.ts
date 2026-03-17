import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { Db } from '@paperclipai/db';
import { invites, joinRequests } from '@paperclipai/db';

import { DATABASE } from './database.module.js';
import { DrizzleAccessMembershipRepository } from './drizzle-access-membership.repository.js';
import type {
  IAccessRepository,
  CreateInviteInput,
  CreateJoinRequestInput,
  CompanyMembership,
  GrantInput,
} from '../../core/ports/access.repository.js';
import type { Invite } from '../../core/entities/invite.entity.js';
import type { JoinRequest } from '../../core/entities/join-request.entity.js';

/**
 * Composes invite/join-request operations with membership operations
 * (delegated to DrizzleAccessMembershipRepository) under the IAccessRepository interface.
 */
@Injectable()
export class DrizzleAccessRepository implements IAccessRepository {
  private readonly membership: DrizzleAccessMembershipRepository;

  constructor(@Inject(DATABASE) private readonly db: Db) {
    this.membership = new DrizzleAccessMembershipRepository(db);
  }

  // ── Invite operations ──────────────────────────────────────────────

  async findInviteByTokenHash(tokenHash: string): Promise<Invite | null> {
    return this.db
      .select()
      .from(invites)
      .where(eq(invites.tokenHash, tokenHash))
      .then((rows) => rows[0] ?? null) as Promise<Invite | null>;
  }

  async findInviteById(id: string): Promise<Invite | null> {
    return this.db
      .select()
      .from(invites)
      .where(eq(invites.id, id))
      .then((rows) => rows[0] ?? null) as Promise<Invite | null>;
  }

  async createInvite(data: CreateInviteInput): Promise<Invite> {
    const rows = await this.db
      .insert(invites)
      .values(data as typeof invites.$inferInsert)
      .returning();
    return rows[0] as Invite;
  }

  async revokeInvite(id: string): Promise<Invite | null> {
    const rows = await this.db
      .update(invites)
      .set({ revokedAt: new Date(), updatedAt: new Date() })
      .where(eq(invites.id, id))
      .returning();
    return (rows[0] ?? null) as Invite | null;
  }

  async markInviteAccepted(id: string): Promise<Invite | null> {
    const rows = await this.db
      .update(invites)
      .set({ acceptedAt: new Date(), updatedAt: new Date() })
      .where(eq(invites.id, id))
      .returning();
    return (rows[0] ?? null) as Invite | null;
  }

  // ── Join request operations ────────────────────────────────────────

  async findJoinRequestByInviteId(inviteId: string): Promise<JoinRequest | null> {
    return this.db
      .select()
      .from(joinRequests)
      .where(eq(joinRequests.inviteId, inviteId))
      .then((rows) => rows[0] ?? null) as Promise<JoinRequest | null>;
  }

  async findJoinRequestById(id: string): Promise<JoinRequest | null> {
    return this.db
      .select()
      .from(joinRequests)
      .where(eq(joinRequests.id, id))
      .then((rows) => rows[0] ?? null) as Promise<JoinRequest | null>;
  }

  async listJoinRequestsByCompany(companyId: string): Promise<JoinRequest[]> {
    return this.db
      .select()
      .from(joinRequests)
      .where(eq(joinRequests.companyId, companyId))
      .orderBy(desc(joinRequests.createdAt)) as Promise<JoinRequest[]>;
  }

  async createJoinRequestInTransaction(
    inviteId: string,
    data: Omit<CreateJoinRequestInput, 'inviteId'>,
  ): Promise<JoinRequest> {
    return this.db.transaction(async (tx) => {
      await tx
        .update(invites)
        .set({ acceptedAt: new Date(), updatedAt: new Date() })
        .where(
          and(eq(invites.id, inviteId), isNull(invites.acceptedAt), isNull(invites.revokedAt)),
        );
      const rows = await tx
        .insert(joinRequests)
        .values({ inviteId, ...data } as typeof joinRequests.$inferInsert)
        .returning();
      return rows[0] as JoinRequest;
    });
  }

  async updateJoinRequest(
    id: string,
    data: Partial<Pick<JoinRequest, 'requestIp' | 'agentName' | 'capabilities' | 'adapterType' | 'agentDefaultsPayload'>>,
  ): Promise<JoinRequest | null> {
    const rows = await this.db
      .update(joinRequests)
      .set({ ...data, updatedAt: new Date() } as Partial<typeof joinRequests.$inferInsert>)
      .where(eq(joinRequests.id, id))
      .returning();
    return (rows[0] ?? null) as JoinRequest | null;
  }

  async approveJoinRequest(id: string, approvedByUserId: string | null, createdAgentId: string | null): Promise<JoinRequest | null> {
    const rows = await this.db
      .update(joinRequests)
      .set({
        status: 'approved',
        approvedByUserId,
        approvedAt: new Date(),
        createdAgentId,
        updatedAt: new Date(),
      } as Partial<typeof joinRequests.$inferInsert>)
      .where(eq(joinRequests.id, id))
      .returning();
    return (rows[0] ?? null) as JoinRequest | null;
  }

  async rejectJoinRequest(id: string, rejectedByUserId: string | null): Promise<JoinRequest | null> {
    const rows = await this.db
      .update(joinRequests)
      .set({
        status: 'rejected',
        rejectedByUserId,
        rejectedAt: new Date(),
        updatedAt: new Date(),
      } as Partial<typeof joinRequests.$inferInsert>)
      .where(eq(joinRequests.id, id))
      .returning();
    return (rows[0] ?? null) as JoinRequest | null;
  }

  async consumeClaimSecret(id: string): Promise<JoinRequest | null> {
    const rows = await this.db
      .update(joinRequests)
      .set({ claimSecretConsumedAt: new Date(), updatedAt: new Date() } as Partial<typeof joinRequests.$inferInsert>)
      .where(and(eq(joinRequests.id, id), isNull(joinRequests.claimSecretConsumedAt)))
      .returning();
    return (rows[0] ?? null) as JoinRequest | null;
  }

  // ── Delegated membership operations ────────────────────────────────

  listMembers(companyId: string) { return this.membership.listMembers(companyId); }
  getMembership(companyId: string, principalType: string, principalId: string) { return this.membership.getMembership(companyId, principalType, principalId); }
  ensureMembership(companyId: string, principalType: string, principalId: string, membershipRole: string | null = 'member', status: string = 'active') { return this.membership.ensureMembership(companyId, principalType, principalId, membershipRole, status); }
  setMemberPermissions(companyId: string, memberId: string, grants: GrantInput[], grantedByUserId: string | null) { return this.membership.setMemberPermissions(companyId, memberId, grants, grantedByUserId); }
  setPrincipalGrants(companyId: string, principalType: string, principalId: string, grants: GrantInput[], grantedByUserId: string | null) { return this.membership.setPrincipalGrants(companyId, principalType, principalId, grants, grantedByUserId); }
  hasPermission(companyId: string, principalType: string, principalId: string, permissionKey: string) { return this.membership.hasPermission(companyId, principalType, principalId, permissionKey); }
  canUser(companyId: string, userId: string, permissionKey: string) { return this.membership.canUser(companyId, userId, permissionKey); }
  isInstanceAdmin(userId: string) { return this.membership.isInstanceAdmin(userId); }
  promoteInstanceAdmin(userId: string) { return this.membership.promoteInstanceAdmin(userId); }
  demoteInstanceAdmin(userId: string) { return this.membership.demoteInstanceAdmin(userId) as Promise<CompanyMembership | null>; }
  listUserCompanyAccess(userId: string) { return this.membership.listUserCompanyAccess(userId); }
  setUserCompanyAccess(userId: string, companyIds: string[]) { return this.membership.setUserCompanyAccess(userId, companyIds); }
  createAgentApiKey(agentId: string, companyId: string, name: string) { return this.membership.createAgentApiKey(agentId, companyId, name); }
  hasAgentApiKey(agentId: string) { return this.membership.hasAgentApiKey(agentId); }
}
