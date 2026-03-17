import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, gt, isNull, sql } from 'drizzle-orm';
import type { Db } from '@paperclipai/db';
import { instanceUserRoles, invites } from '@paperclipai/db';

import { DATABASE } from '../../infrastructure/database/index.js';
import { APP_CONFIG, type Config } from '../../config/index.js';

export interface HealthResponse {
  status: string;
  deploymentMode: string;
  deploymentExposure: string;
  authReady: boolean;
  bootstrapStatus: 'ready' | 'bootstrap_pending';
  bootstrapInviteActive: boolean;
  features: {
    companyDeletionEnabled: boolean;
  };
}

@Injectable()
export class HealthService {
  constructor(
    @Inject(DATABASE) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: Config,
  ) {}

  async getHealth(): Promise<HealthResponse> {
    let bootstrapStatus: 'ready' | 'bootstrap_pending' = 'ready';
    let bootstrapInviteActive = false;

    if (this.config.deploymentMode === 'authenticated') {
      const roleCount = await this.db
        .select({ count: count() })
        .from(instanceUserRoles)
        .where(sql`${instanceUserRoles.role} = 'instance_admin'`)
        .then((rows) => Number(rows[0]?.count ?? 0));
      bootstrapStatus = roleCount > 0 ? 'ready' : 'bootstrap_pending';

      if (bootstrapStatus === 'bootstrap_pending') {
        const now = new Date();
        const inviteCount = await this.db
          .select({ count: count() })
          .from(invites)
          .where(
            and(
              eq(invites.inviteType, 'bootstrap_ceo'),
              isNull(invites.revokedAt),
              isNull(invites.acceptedAt),
              gt(invites.expiresAt, now),
            ),
          )
          .then((rows) => Number(rows[0]?.count ?? 0));
        bootstrapInviteActive = inviteCount > 0;
      }
    }

    return {
      status: 'ok',
      deploymentMode: this.config.deploymentMode,
      deploymentExposure: this.config.deploymentExposure,
      authReady: true,
      bootstrapStatus,
      bootstrapInviteActive,
      features: {
        companyDeletionEnabled: this.config.companyDeletionEnabled ?? true,
      },
    };
  }
}
