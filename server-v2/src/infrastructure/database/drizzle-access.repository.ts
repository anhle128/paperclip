import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '@paperclipai/db';
import { invites, joinRequests, instanceUserRoles } from '@paperclipai/db';

import { DATABASE } from './database.module.js';
import type {
  IAccessRepository,
  CreateInviteInput,
  CreateJoinRequestInput,
} from '../../core/ports/access.repository.js';
import type { Invite } from '../../core/entities/invite.entity.js';
import type { JoinRequest } from '../../core/entities/join-request.entity.js';

@Injectable()
export class DrizzleAccessRepository implements IAccessRepository {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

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

  async findJoinRequestByInviteId(inviteId: string): Promise<JoinRequest | null> {
    return this.db
      .select()
      .from(joinRequests)
      .where(eq(joinRequests.inviteId, inviteId))
      .then((rows) => rows[0] ?? null) as Promise<JoinRequest | null>;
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
          and(
            eq(invites.id, inviteId),
            isNull(invites.acceptedAt),
            isNull(invites.revokedAt),
          ),
        );

      const rows = await tx
        .insert(joinRequests)
        .values({
          inviteId,
          ...data,
        } as typeof joinRequests.$inferInsert)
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

  async isInstanceAdmin(userId: string): Promise<boolean> {
    const row = await this.db
      .select({ id: instanceUserRoles.id })
      .from(instanceUserRoles)
      .where(
        and(
          eq(instanceUserRoles.userId, userId),
          eq(instanceUserRoles.role, 'instance_admin'),
        ),
      )
      .then((rows) => rows[0] ?? null);
    return Boolean(row);
  }

  async promoteInstanceAdmin(userId: string): Promise<void> {
    const existing = await this.isInstanceAdmin(userId);
    if (existing) return;
    await this.db
      .insert(instanceUserRoles)
      .values({ userId, role: 'instance_admin' });
  }
}
