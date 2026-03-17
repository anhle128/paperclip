import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import type { Db } from '@paperclipai/db';
import {
  companyMemberships,
  principalPermissionGrants,
  agentApiKeys,
  instanceUserRoles,
} from '@paperclipai/db';

import { DATABASE } from './database.module.js';
import type { CompanyMembership, GrantInput } from '../../core/ports/access.repository.js';

function createToken(): string {
  return `pcp_${randomBytes(32).toString('hex')}`;
}

function hashApiKeyToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Handles membership, permissions, instance admin, user company access,
 * and agent API key operations for the access module.
 */
@Injectable()
export class DrizzleAccessMembershipRepository {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  // ── Membership operations ──────────────────────────────────────────

  async listMembers(companyId: string): Promise<CompanyMembership[]> {
    return this.db
      .select()
      .from(companyMemberships)
      .where(eq(companyMemberships.companyId, companyId))
      .orderBy(sql`${companyMemberships.createdAt} desc`) as Promise<CompanyMembership[]>;
  }

  async getMembership(companyId: string, principalType: string, principalId: string): Promise<CompanyMembership | null> {
    return this.db
      .select()
      .from(companyMemberships)
      .where(
        and(
          eq(companyMemberships.companyId, companyId),
          eq(companyMemberships.principalType, principalType),
          eq(companyMemberships.principalId, principalId),
        ),
      )
      .then((rows) => rows[0] ?? null) as Promise<CompanyMembership | null>;
  }

  async ensureMembership(
    companyId: string,
    principalType: string,
    principalId: string,
    membershipRole: string | null = 'member',
    status: string = 'active',
  ): Promise<CompanyMembership> {
    const existing = await this.getMembership(companyId, principalType, principalId);
    if (existing) {
      if (existing.status !== status || existing.membershipRole !== membershipRole) {
        const rows = await this.db
          .update(companyMemberships)
          .set({ status, membershipRole, updatedAt: new Date() })
          .where(eq(companyMemberships.id, existing.id))
          .returning();
        return (rows[0] ?? existing) as CompanyMembership;
      }
      return existing;
    }
    const rows = await this.db
      .insert(companyMemberships)
      .values({ companyId, principalType, principalId, status, membershipRole })
      .returning();
    return rows[0] as CompanyMembership;
  }

  async setMemberPermissions(
    companyId: string,
    memberId: string,
    grants: GrantInput[],
    grantedByUserId: string | null,
  ): Promise<CompanyMembership | null> {
    const member = await this.db
      .select()
      .from(companyMemberships)
      .where(and(eq(companyMemberships.companyId, companyId), eq(companyMemberships.id, memberId)))
      .then((rows) => rows[0] ?? null);
    if (!member) return null;

    await this.db.transaction(async (tx) => {
      await tx
        .delete(principalPermissionGrants)
        .where(
          and(
            eq(principalPermissionGrants.companyId, companyId),
            eq(principalPermissionGrants.principalType, member.principalType),
            eq(principalPermissionGrants.principalId, member.principalId),
          ),
        );
      if (grants.length > 0) {
        await tx.insert(principalPermissionGrants).values(
          grants.map((grant) => ({
            companyId,
            principalType: member.principalType,
            principalId: member.principalId,
            permissionKey: grant.permissionKey,
            scope: grant.scope ?? null,
            grantedByUserId,
            createdAt: new Date(),
            updatedAt: new Date(),
          })),
        );
      }
    });
    return member as CompanyMembership;
  }

  async setPrincipalGrants(
    companyId: string,
    principalType: string,
    principalId: string,
    grants: GrantInput[],
    grantedByUserId: string | null,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .delete(principalPermissionGrants)
        .where(
          and(
            eq(principalPermissionGrants.companyId, companyId),
            eq(principalPermissionGrants.principalType, principalType),
            eq(principalPermissionGrants.principalId, principalId),
          ),
        );
      if (grants.length === 0) return;
      await tx.insert(principalPermissionGrants).values(
        grants.map((grant) => ({
          companyId,
          principalType,
          principalId,
          permissionKey: grant.permissionKey,
          scope: grant.scope ?? null,
          grantedByUserId,
          createdAt: new Date(),
          updatedAt: new Date(),
        })),
      );
    });
  }

  async hasPermission(companyId: string, principalType: string, principalId: string, permissionKey: string): Promise<boolean> {
    const membership = await this.getMembership(companyId, principalType, principalId);
    if (!membership || membership.status !== 'active') return false;
    const grant = await this.db
      .select({ id: principalPermissionGrants.id })
      .from(principalPermissionGrants)
      .where(
        and(
          eq(principalPermissionGrants.companyId, companyId),
          eq(principalPermissionGrants.principalType, principalType),
          eq(principalPermissionGrants.principalId, principalId),
          eq(principalPermissionGrants.permissionKey, permissionKey),
        ),
      )
      .then((rows) => rows[0] ?? null);
    return Boolean(grant);
  }

  async canUser(companyId: string, userId: string, permissionKey: string): Promise<boolean> {
    if (await this.isInstanceAdmin(userId)) return true;
    return this.hasPermission(companyId, 'user', userId, permissionKey);
  }

  // ── Instance admin operations ──────────────────────────────────────

  async isInstanceAdmin(userId: string): Promise<boolean> {
    const row = await this.db
      .select({ id: instanceUserRoles.id })
      .from(instanceUserRoles)
      .where(and(eq(instanceUserRoles.userId, userId), eq(instanceUserRoles.role, 'instance_admin')))
      .then((rows) => rows[0] ?? null);
    return Boolean(row);
  }

  async promoteInstanceAdmin(userId: string): Promise<void> {
    const existing = await this.isInstanceAdmin(userId);
    if (existing) return;
    await this.db.insert(instanceUserRoles).values({ userId, role: 'instance_admin' });
  }

  async demoteInstanceAdmin(userId: string): Promise<Record<string, unknown> | null> {
    const rows = await this.db
      .delete(instanceUserRoles)
      .where(and(eq(instanceUserRoles.userId, userId), eq(instanceUserRoles.role, 'instance_admin')))
      .returning();
    return (rows[0] ?? null) as Record<string, unknown> | null;
  }

  // ── User company access operations ─────────────────────────────────

  async listUserCompanyAccess(userId: string): Promise<CompanyMembership[]> {
    return this.db
      .select()
      .from(companyMemberships)
      .where(and(eq(companyMemberships.principalType, 'user'), eq(companyMemberships.principalId, userId)))
      .orderBy(sql`${companyMemberships.createdAt} desc`) as Promise<CompanyMembership[]>;
  }

  async setUserCompanyAccess(userId: string, companyIds: string[]): Promise<CompanyMembership[]> {
    const existing = await this.listUserCompanyAccess(userId);
    const existingByCompany = new Map(existing.map((row) => [row.companyId, row]));
    const target = new Set(companyIds);

    await this.db.transaction(async (tx) => {
      const toDelete = existing.filter((row) => !target.has(row.companyId)).map((row) => row.id);
      if (toDelete.length > 0) {
        await tx.delete(companyMemberships).where(inArray(companyMemberships.id, toDelete));
      }
      for (const companyId of target) {
        if (existingByCompany.has(companyId)) continue;
        await tx.insert(companyMemberships).values({
          companyId,
          principalType: 'user',
          principalId: userId,
          status: 'active',
          membershipRole: 'member',
        });
      }
    });
    return this.listUserCompanyAccess(userId);
  }

  // ── Agent API key operations ───────────────────────────────────────

  async createAgentApiKey(agentId: string, companyId: string, name: string): Promise<{ id: string; token: string; createdAt: Date }> {
    const token = createToken();
    const keyHash = hashApiKeyToken(token);
    const rows = await this.db
      .insert(agentApiKeys)
      .values({ agentId, companyId, name, keyHash })
      .returning();
    const created = rows[0]!;
    return { id: created.id, token, createdAt: created.createdAt };
  }

  async hasAgentApiKey(agentId: string): Promise<boolean> {
    const row = await this.db
      .select({ id: agentApiKeys.id })
      .from(agentApiKeys)
      .where(eq(agentApiKeys.agentId, agentId))
      .then((rows) => rows[0] ?? null);
    return Boolean(row);
  }
}
