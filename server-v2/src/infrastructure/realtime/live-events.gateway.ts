import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { Inject, Logger, Optional } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { WebSocket, WebSocketServer } from 'ws';
import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '@paperclipai/db';
import { agentApiKeys, companyMemberships, instanceUserRoles } from '@paperclipai/db';

import { APP_CONFIG, type Config } from '../../config/index.js';
import { DATABASE } from '../database/index.js';
import {
  SESSION_FROM_HEADERS_RESOLVER,
  type SessionFromHeadersResolver,
} from '../auth/index.js';
import { LIVE_EVENTS_SUBSCRIBE } from './realtime.tokens.js';

type SubscribeFn = (companyId: string, listener: (event: unknown) => void) => () => void;

interface UpgradeContext {
  companyId: string;
  actorType: 'board' | 'agent';
  actorId: string;
}

/** Key attached to IncomingMessage during upgrade auth. */
const UPGRADE_CTX_KEY = '__paperclipUpgradeCtx';

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function parseCompanyId(pathname: string): string | null {
  const match = pathname.match(/^\/api\/companies\/([^/]+)\/events\/ws$/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1] ?? '');
  } catch {
    return null;
  }
}

function parseBearerToken(rawAuth: string | string[] | undefined): string | null {
  const auth = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
  if (!auth) return null;
  if (!auth.toLowerCase().startsWith('bearer ')) return null;
  const token = auth.slice('bearer '.length).trim();
  return token.length > 0 ? token : null;
}

function headersFromIncomingMessage(req: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [key, raw] of Object.entries(req.headers)) {
    if (!raw) continue;
    if (Array.isArray(raw)) {
      for (const value of raw) headers.append(key, value);
      continue;
    }
    headers.set(key, raw);
  }
  return headers;
}

/**
 * NestJS WebSocket gateway for company-scoped live events.
 * Mirrors old server's live-events-ws.ts behaviour:
 * - Auth during handleConnection (API key, session, local_trusted)
 * - Subscribes to per-company EventEmitter and pushes JSON to client
 * - Ping/pong heartbeat every 30 s
 */
@WebSocketGateway({ path: '/api/companies' })
export class LiveEventsGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(LiveEventsGateway.name);
  private readonly cleanupByClient = new Map<WebSocket, () => void>();
  private readonly aliveByClient = new Map<WebSocket, boolean>();
  private pingInterval: ReturnType<typeof setInterval> | null = null;

  constructor(
    @Inject(DATABASE) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: Config,
    @Inject(LIVE_EVENTS_SUBSCRIBE) private readonly subscribe: SubscribeFn,
    @Optional()
    @Inject(SESSION_FROM_HEADERS_RESOLVER)
    private readonly resolveSessionFromHeaders: SessionFromHeadersResolver | null,
  ) {}

  afterInit(server: WebSocketServer): void {
    this.pingInterval = setInterval(() => {
      for (const client of server.clients) {
        if (!this.aliveByClient.get(client)) {
          client.terminate();
          continue;
        }
        this.aliveByClient.set(client, false);
        client.ping();
      }
    }, 30_000);
  }

  async handleConnection(client: WebSocket, req: IncomingMessage): Promise<void> {
    const url = new URL(req.url ?? '', 'http://localhost');
    const companyId = parseCompanyId(url.pathname);

    if (!companyId) {
      client.close(1008, 'invalid path');
      return;
    }

    const context = await this.authorizeUpgrade(req, companyId, url);
    if (!context) {
      client.close(1008, 'forbidden');
      return;
    }

    const unsubscribe = this.subscribe(context.companyId, (event) => {
      if (client.readyState !== client.OPEN) return;
      client.send(JSON.stringify(event));
    });

    this.cleanupByClient.set(client, unsubscribe);
    this.aliveByClient.set(client, true);

    client.on('pong', () => {
      this.aliveByClient.set(client, true);
    });

    client.on('error', (err: Error) => {
      this.logger.warn(`live websocket client error companyId=${context.companyId}: ${err.message}`);
    });
  }

  handleDisconnect(client: WebSocket): void {
    const cleanup = this.cleanupByClient.get(client);
    if (cleanup) cleanup();
    this.cleanupByClient.delete(client);
    this.aliveByClient.delete(client);
  }

  onModuleDestroy(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  /** Authorize WS upgrade — mirrors old server authorizeUpgrade(). */
  private async authorizeUpgrade(
    req: IncomingMessage,
    companyId: string,
    url: URL,
  ): Promise<UpgradeContext | null> {
    const queryToken = url.searchParams.get('token')?.trim() ?? '';
    const authToken = parseBearerToken(req.headers.authorization);
    const token = authToken ?? (queryToken.length > 0 ? queryToken : null);

    if (!token) {
      if (this.config.deploymentMode === 'local_trusted') {
        return { companyId, actorType: 'board', actorId: 'board' };
      }

      if (this.config.deploymentMode !== 'authenticated' || !this.resolveSessionFromHeaders) {
        return null;
      }

      const session = await this.resolveSessionFromHeaders(headersFromIncomingMessage(req));
      const userId = session?.user?.id;
      if (!userId) return null;

      const [roleRow, memberships] = await Promise.all([
        this.db
          .select({ id: instanceUserRoles.id })
          .from(instanceUserRoles)
          .where(
            and(eq(instanceUserRoles.userId, userId), eq(instanceUserRoles.role, 'instance_admin')),
          )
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

      const hasCompanyMembership = memberships.some((row) => row.companyId === companyId);
      if (!roleRow && !hasCompanyMembership) return null;

      return { companyId, actorType: 'board', actorId: userId };
    }

    const tokenHash = hashToken(token);
    const key = await this.db
      .select()
      .from(agentApiKeys)
      .where(and(eq(agentApiKeys.keyHash, tokenHash), isNull(agentApiKeys.revokedAt)))
      .then((rows) => rows[0] ?? null);

    if (!key || key.companyId !== companyId) return null;

    await this.db
      .update(agentApiKeys)
      .set({ lastUsedAt: new Date() })
      .where(eq(agentApiKeys.id, key.id));

    return { companyId, actorType: 'agent', actorId: key.agentId };
  }
}
