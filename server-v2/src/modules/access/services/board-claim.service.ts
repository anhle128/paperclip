import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Db } from '@paperclipai/db';
import { companies, companyMemberships, instanceUserRoles } from '@paperclipai/db';
import { and, eq } from 'drizzle-orm';

import { APP_CONFIG, type Config } from '../../../config/index.js';
import { DATABASE } from '../../../infrastructure/database/index.js';

const LOCAL_BOARD_USER_ID = 'local-board';
const CLAIM_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

type ChallengeStatus = 'available' | 'claimed' | 'expired' | 'invalid';

interface ClaimChallenge {
  token: string;
  code: string;
  createdAt: Date;
  expiresAt: Date;
  claimedAt: Date | null;
  claimedByUserId: string | null;
}

@Injectable()
export class BoardClaimService {
  private activeChallenge: ClaimChallenge | null = null;

  constructor(
    @Inject(DATABASE) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: Config,
  ) {}

  /** Initialize board claim challenge on startup (authenticated mode only). */
  async initialize(): Promise<void> {
    if (this.config.deploymentMode !== 'authenticated') {
      this.activeChallenge = null;
      return;
    }

    const admins = await this.db
      .select({ userId: instanceUserRoles.userId })
      .from(instanceUserRoles)
      .where(eq(instanceUserRoles.role, 'instance_admin'));

    const onlyLocalBoardAdmin =
      admins.length === 1 && admins[0]?.userId === LOCAL_BOARD_USER_ID;
    if (!onlyLocalBoardAdmin) {
      this.activeChallenge = null;
      return;
    }

    if (
      !this.activeChallenge ||
      this.activeChallenge.expiresAt.getTime() <= Date.now() ||
      this.activeChallenge.claimedAt
    ) {
      this.activeChallenge = this.createChallenge();
    }
  }

  /** Get the board claim warning URL for startup banner. */
  getWarningUrl(host: string, port: number): string | null {
    if (!this.activeChallenge) return null;
    if (this.activeChallenge.claimedAt || this.activeChallenge.expiresAt.getTime() <= Date.now()) return null;
    const visibleHost = host === '0.0.0.0' ? 'localhost' : host;
    return `http://${visibleHost}:${port}/board-claim/${this.activeChallenge.token}?code=${this.activeChallenge.code}`;
  }

  /** Inspect a board claim challenge by token. */
  inspect(token: string, code: string | undefined) {
    const status = this.getChallengeStatus(token, code);
    if (status === 'invalid') {
      throw new NotFoundException('Board claim challenge not found');
    }
    return {
      status,
      requiresSignIn: true,
      expiresAt: this.activeChallenge?.expiresAt?.toISOString() ?? null,
      claimedByUserId: this.activeChallenge?.claimedByUserId ?? null,
    };
  }

  /** Claim board ownership — promotes user to instance admin, removes local-board. */
  async claim(token: string, code: string | undefined, userId: string) {
    if (!token) throw new NotFoundException('Board claim challenge not found');
    if (!code) throw new BadRequestException('Claim code is required');

    const status = this.getChallengeStatus(token, code);
    if (status === 'invalid') throw new NotFoundException('Board claim challenge not found');
    if (status === 'expired') {
      throw new ConflictException('Board claim challenge expired. Restart server to generate a new one.');
    }
    if (status !== 'available') {
      if (status === 'claimed') {
        return { claimed: true, userId: this.activeChallenge?.claimedByUserId ?? userId };
      }
      throw new ConflictException('Board claim challenge is no longer available');
    }

    await this.db.transaction(async (tx) => {
      // Promote target user to instance admin if not already
      const existingTargetAdmin = await tx
        .select({ id: instanceUserRoles.id })
        .from(instanceUserRoles)
        .where(and(eq(instanceUserRoles.userId, userId), eq(instanceUserRoles.role, 'instance_admin')))
        .then((rows) => rows[0] ?? null);
      if (!existingTargetAdmin) {
        await tx.insert(instanceUserRoles).values({ userId, role: 'instance_admin' });
      }

      // Remove local-board admin
      await tx
        .delete(instanceUserRoles)
        .where(and(eq(instanceUserRoles.userId, LOCAL_BOARD_USER_ID), eq(instanceUserRoles.role, 'instance_admin')));

      // Give user owner membership in all companies
      const allCompanies = await tx.select({ id: companies.id }).from(companies);
      for (const company of allCompanies) {
        const existing = await tx
          .select({ id: companyMemberships.id, status: companyMemberships.status })
          .from(companyMemberships)
          .where(
            and(
              eq(companyMemberships.companyId, company.id),
              eq(companyMemberships.principalType, 'user'),
              eq(companyMemberships.principalId, userId),
            ),
          )
          .then((rows) => rows[0] ?? null);

        if (!existing) {
          await tx.insert(companyMemberships).values({
            companyId: company.id,
            principalType: 'user',
            principalId: userId,
            status: 'active',
            membershipRole: 'owner',
          });
          continue;
        }

        if (existing.status !== 'active') {
          await tx
            .update(companyMemberships)
            .set({ status: 'active', membershipRole: 'owner', updatedAt: new Date() })
            .where(eq(companyMemberships.id, existing.id));
        }
      }
    });

    if (this.activeChallenge && this.activeChallenge.token === token) {
      this.activeChallenge.claimedAt = new Date();
      this.activeChallenge.claimedByUserId = userId;
    }

    return { claimed: true, userId };
  }

  // ── Private helpers ────────────────────────────────────────────────

  private createChallenge(now = new Date()): ClaimChallenge {
    return {
      token: randomBytes(24).toString('hex'),
      code: randomBytes(12).toString('hex'),
      createdAt: now,
      expiresAt: new Date(now.getTime() + CLAIM_TTL_MS),
      claimedAt: null,
      claimedByUserId: null,
    };
  }

  private getChallengeStatus(token: string, code: string | undefined): ChallengeStatus {
    if (!this.activeChallenge) return 'invalid';
    if (this.activeChallenge.token !== token) return 'invalid';
    if (this.activeChallenge.code !== (code ?? '')) return 'invalid';
    if (this.activeChallenge.claimedAt) return 'claimed';
    if (this.activeChallenge.expiresAt.getTime() <= Date.now()) return 'expired';
    return 'available';
  }
}
