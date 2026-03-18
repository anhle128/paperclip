import { Global, Module, type OnModuleInit } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import type { Db } from '@paperclipai/db';
import { authUsers, companies, companyMemberships, instanceUserRoles } from '@paperclipai/db';
import { and, eq } from 'drizzle-orm';
import type { Request } from 'express';
import type { IncomingHttpHeaders } from 'node:http';

import { APP_CONFIG, type Config } from '../../config/index.js';
import { DATABASE } from '../database/index.js';
import {
  AUTH_READY,
  BETTER_AUTH_INSTANCE,
  SESSION_FROM_HEADERS_RESOLVER,
  SESSION_RESOLVER,
} from './auth.tokens.js';
import { BetterAuthController } from './better-auth.controller.js';

const LOCAL_BOARD_USER_ID = 'local-board';
const LOCAL_BOARD_USER_NAME = 'Local Board';
const LOCAL_BOARD_USER_EMAIL = 'local@paperclip.local';

export type SessionResult = {
  session: { id: string; userId: string } | null;
  user: { id: string; email?: string | null; name?: string | null } | null;
};

export type SessionResolver = (req: Request) => Promise<SessionResult | null>;
export type SessionFromHeadersResolver = (headers: Headers) => Promise<SessionResult | null>;

@Global()
@Module({})
export class AuthModule implements OnModuleInit {
  // BetterAuthController is registered dynamically in register() below
  constructor(
    @Inject(DATABASE) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: Config,
  ) {}

  /** Runs during app startup — ensures local-board principal or initializes Better Auth. */
  async onModuleInit(): Promise<void> {
    if (this.config.deploymentMode === 'local_trusted') {
      await this.ensureLocalTrustedBoardPrincipal();
    }
  }

  /** Create/update local-board user, instance admin role, and company memberships. */
  private async ensureLocalTrustedBoardPrincipal(): Promise<void> {
    const now = new Date();
    const existingUser = await this.db
      .select({ id: authUsers.id })
      .from(authUsers)
      .where(eq(authUsers.id, LOCAL_BOARD_USER_ID))
      .then((rows) => rows[0] ?? null);

    if (!existingUser) {
      await this.db.insert(authUsers).values({
        id: LOCAL_BOARD_USER_ID,
        name: LOCAL_BOARD_USER_NAME,
        email: LOCAL_BOARD_USER_EMAIL,
        emailVerified: true,
        image: null,
        createdAt: now,
        updatedAt: now,
      });
    }

    const role = await this.db
      .select({ id: instanceUserRoles.id })
      .from(instanceUserRoles)
      .where(and(eq(instanceUserRoles.userId, LOCAL_BOARD_USER_ID), eq(instanceUserRoles.role, 'instance_admin')))
      .then((rows) => rows[0] ?? null);
    if (!role) {
      await this.db.insert(instanceUserRoles).values({
        userId: LOCAL_BOARD_USER_ID,
        role: 'instance_admin',
      });
    }

    const companyRows = await this.db.select({ id: companies.id }).from(companies);
    for (const company of companyRows) {
      const membership = await this.db
        .select({ id: companyMemberships.id })
        .from(companyMemberships)
        .where(
          and(
            eq(companyMemberships.companyId, company.id),
            eq(companyMemberships.principalType, 'user'),
            eq(companyMemberships.principalId, LOCAL_BOARD_USER_ID),
          ),
        )
        .then((rows) => rows[0] ?? null);
      if (membership) continue;
      await this.db.insert(companyMemberships).values({
        companyId: company.id,
        principalType: 'user',
        principalId: LOCAL_BOARD_USER_ID,
        status: 'active',
        membershipRole: 'owner',
      });
    }
  }

  /**
   * Dynamic factory providers — resolved at module registration time.
   * In authenticated mode: creates Better Auth instance + session resolvers.
   * In local_trusted mode: provides null/noop placeholders.
   */
  static register() {
    return {
      module: AuthModule,
      controllers: [BetterAuthController],
      providers: [
        {
          provide: BETTER_AUTH_INSTANCE,
          inject: [DATABASE, APP_CONFIG],
          useFactory: async (db: Db, config: Config) => {
            if (config.deploymentMode !== 'authenticated') return null;

            const {
              createBetterAuthInstance,
              deriveAuthTrustedOrigins,
            } = await import('@paperclipai/server/auth/better-auth');

            const derivedOrigins = deriveAuthTrustedOrigins(config);
            const envOrigins = (process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? '')
              .split(',')
              .map((v) => v.trim())
              .filter((v) => v.length > 0);
            const effectiveOrigins = Array.from(new Set([...derivedOrigins, ...envOrigins]));

            return createBetterAuthInstance(db, config, effectiveOrigins);
          },
        },
        {
          provide: SESSION_RESOLVER,
          inject: [BETTER_AUTH_INSTANCE],
          useFactory: (auth: unknown): SessionResolver | null => {
            if (!auth) return null;
            // Lazy import to avoid loading better-auth in local_trusted mode
            const resolverPromise = import('@paperclipai/server/auth/better-auth').then(
              (mod) => mod.resolveBetterAuthSession,
            );
            return async (req: Request) => {
              const resolve = await resolverPromise;
              return resolve(auth as Parameters<typeof resolve>[0], req);
            };
          },
        },
        {
          provide: SESSION_FROM_HEADERS_RESOLVER,
          inject: [BETTER_AUTH_INSTANCE],
          useFactory: (auth: unknown): SessionFromHeadersResolver | null => {
            if (!auth) return null;
            const resolverPromise = import('@paperclipai/server/auth/better-auth').then(
              (mod) => mod.resolveBetterAuthSessionFromHeaders,
            );
            return async (headers: Headers) => {
              const resolve = await resolverPromise;
              return resolve(auth as Parameters<typeof resolve>[0], headers);
            };
          },
        },
        {
          provide: AUTH_READY,
          inject: [APP_CONFIG, BETTER_AUTH_INSTANCE],
          useFactory: (config: Config, auth: unknown): boolean => {
            if (config.deploymentMode === 'local_trusted') return true;
            return auth != null;
          },
        },
      ],
      exports: [BETTER_AUTH_INSTANCE, SESSION_RESOLVER, SESSION_FROM_HEADERS_RESOLVER, AUTH_READY],
    };
  }
}
