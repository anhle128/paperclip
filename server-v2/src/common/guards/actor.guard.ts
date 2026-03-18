import { createHash } from 'node:crypto';
import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '@paperclipai/db';
import { agentApiKeys, agents, companyMemberships, instanceUserRoles } from '@paperclipai/db';
import { verifyLocalAgentJwt } from '@paperclipai/server/agent-auth-jwt';
import pino from 'pino';

import { DATABASE } from '../../infrastructure/database/index.js';
import { APP_CONFIG, type Config } from '../../config/index.js';
import { SESSION_RESOLVER, type SessionResolver } from '../../infrastructure/auth/index.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { REQUEST_ACTOR_KEY, type Actor } from '../types/index.js';

const logger = pino({ name: 'actor-guard' });

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * NestJS guard that resolves the request actor (board/agent/none).
 *
 * Ports auth logic from old server middleware/auth.ts:
 * - local_trusted mode: implicit board actor
 * - authenticated mode: session resolution, bearer token (API key / JWT)
 * - @Public() routes skip auth entirely
 */
@Injectable()
export class ActorGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(DATABASE) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: Config,
    @Optional() @Inject(SESSION_RESOLVER) private readonly resolveSession: SessionResolver | null = null,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Skip auth for @Public() routes
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      const request = context.switchToHttp().getRequest();
      request[REQUEST_ACTOR_KEY] = { type: 'none', source: 'none' } satisfies Actor;
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const runIdHeader = request.headers?.['x-paperclip-run-id'] as string | undefined;

    // Default actor based on deployment mode
    const defaultActor: Actor =
      this.config.deploymentMode === 'local_trusted'
        ? { type: 'board', userId: 'local-board', isInstanceAdmin: true, source: 'local_implicit' }
        : { type: 'none', source: 'none' };

    request[REQUEST_ACTOR_KEY] = defaultActor;

    const authHeader = request.headers?.authorization as string | undefined;

    // No bearer token — try session resolution in authenticated mode
    if (!authHeader?.toLowerCase().startsWith('bearer ')) {
      if (this.config.deploymentMode === 'authenticated' && this.resolveSession) {
        try {
          const session = await this.resolveSession(request);
          if (session?.user?.id) {
            const userId = session.user.id;
            const [roleRow, memberships] = await Promise.all([
              this.db
                .select({ id: instanceUserRoles.id })
                .from(instanceUserRoles)
                .where(and(eq(instanceUserRoles.userId, userId), eq(instanceUserRoles.role, 'instance_admin')))
                .then((rows) => rows[0] ?? null),
              this.db
                .select({ companyId: companyMemberships.companyId })
                .from(companyMemberships)
                .where(
                  and(
                    eq(companyMemberships.principalType, 'user'),
                    eq(companyMemberships.principalId, userId),
                    eq(companyMemberships.status, 'active'),
                  ),
                ),
            ]);
            request[REQUEST_ACTOR_KEY] = {
              type: 'board',
              userId,
              companyIds: memberships.map((row) => row.companyId),
              isInstanceAdmin: Boolean(roleRow),
              runId: runIdHeader ?? undefined,
              source: 'session',
            } satisfies Actor;
            return true;
          }
        } catch (err) {
          logger.warn(
            { err, method: request.method, url: request.originalUrl },
            'Failed to resolve auth session from request headers',
          );
        }
      }
      if (runIdHeader && request[REQUEST_ACTOR_KEY]) {
        request[REQUEST_ACTOR_KEY] = { ...request[REQUEST_ACTOR_KEY], runId: runIdHeader };
      }
      return true;
    }

    const token = authHeader.slice('bearer '.length).trim();
    if (!token) return true;

    // Try API key lookup first
    const tokenHash = hashToken(token);
    const key = await this.db
      .select()
      .from(agentApiKeys)
      .where(and(eq(agentApiKeys.keyHash, tokenHash), isNull(agentApiKeys.revokedAt)))
      .then((rows) => rows[0] ?? null);

    if (!key) {
      // Fall back to JWT verification
      const actor = await this.resolveJwtActor(token, runIdHeader);
      if (actor) {
        request[REQUEST_ACTOR_KEY] = actor;
      }
      return true;
    }

    // API key found — update lastUsedAt and resolve agent
    await this.db
      .update(agentApiKeys)
      .set({ lastUsedAt: new Date() })
      .where(eq(agentApiKeys.id, key.id));

    const agentRecord = await this.db
      .select()
      .from(agents)
      .where(eq(agents.id, key.agentId))
      .then((rows) => rows[0] ?? null);

    if (!agentRecord || agentRecord.status === 'terminated' || agentRecord.status === 'pending_approval') {
      return true;
    }

    request[REQUEST_ACTOR_KEY] = {
      type: 'agent',
      agentId: key.agentId,
      companyId: key.companyId,
      keyId: key.id,
      runId: runIdHeader ?? undefined,
      source: 'agent_key',
    } satisfies Actor;

    return true;
  }

  /** Verify a JWT token and resolve the agent actor. */
  private async resolveJwtActor(token: string, runIdHeader?: string): Promise<Actor | null> {
    const claims = verifyLocalAgentJwt(token);
    if (!claims) return null;

    const agentRecord = await this.db
      .select()
      .from(agents)
      .where(eq(agents.id, claims.sub))
      .then((rows) => rows[0] ?? null);

    if (!agentRecord || agentRecord.companyId !== claims.company_id) return null;
    if (agentRecord.status === 'terminated' || agentRecord.status === 'pending_approval') return null;

    return {
      type: 'agent',
      agentId: claims.sub,
      companyId: claims.company_id,
      keyId: undefined,
      runId: runIdHeader || claims.run_id || undefined,
      source: 'agent_jwt',
    };
  }
}
