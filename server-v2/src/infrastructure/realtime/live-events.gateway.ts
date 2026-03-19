import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, Optional } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { WebSocket, WebSocketServer } from 'ws';
import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '@paperclipai/db';
import { agentApiKeys, companyMemberships, instanceUserRoles } from '@paperclipai/db';

import { APP_CONFIG, type Config } from '../../config/index.js';
import { DATABASE } from '../database/index.js';
import {
  SESSION_FROM_HEADERS_RESOLVER,
  type SessionFromHeadersResolver,
} from '../auth/index.js';
import { LiveEventsService } from './live-events.service.js';

interface UpgradeContext {
  companyId: string;
  actorType: 'board' | 'agent';
  actorId: string;
}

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

/** Reject a raw socket before the WebSocket handshake completes. */
function rejectUpgrade(socket: Duplex, status: string, reason: string): void {
  socket.write(`HTTP/1.1 ${status}\r\nContent-Type: text/plain\r\n\r\n${reason}`);
  socket.destroy();
}

/**
 * Manual WebSocket server for company-scoped live events.
 * Uses noServer mode with manual upgrade handling (like the legacy server)
 * to support pattern-based path matching on /api/companies/:id/events/ws.
 */
@Injectable()
export class LiveEventsGateway implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(LiveEventsGateway.name);
  private readonly cleanupByClient = new Map<WebSocket, () => void>();
  private readonly aliveByClient = new Map<WebSocket, boolean>();
  private wss: WebSocketServer | null = null;
  private pingInterval: ReturnType<typeof setInterval> | null = null;
  private upgradeHandler: ((req: IncomingMessage, socket: Duplex, head: Buffer) => void) | null =
    null;

  constructor(
    @Inject(DATABASE) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: Config,
    @Inject(LiveEventsService) private readonly liveEventsService: LiveEventsService,
    @Optional()
    @Inject(SESSION_FROM_HEADERS_RESOLVER)
    private readonly resolveSessionFromHeaders: SessionFromHeadersResolver | null,
    @Inject(HttpAdapterHost) private readonly httpAdapterHost: HttpAdapterHost,
  ) {}

  onApplicationBootstrap(): void {
    this.wss = new WebSocketServer({ noServer: true });

    // Ping/pong heartbeat every 30s
    this.pingInterval = setInterval(() => {
      if (!this.wss) return;
      for (const client of this.wss.clients) {
        if (!this.aliveByClient.get(client)) {
          client.terminate();
          continue;
        }
        this.aliveByClient.set(client, false);
        client.ping();
      }
    }, 30_000);

    // Connection handler — runs after successful upgrade
    this.wss.on('connection', (client: WebSocket, req: IncomingMessage) => {
      const context = (req as IncomingMessage & { __upgradeCtx?: UpgradeContext }).__upgradeCtx;
      if (!context) {
        client.close(1008, 'missing context');
        return;
      }

      const sendEvent = (event: unknown) => {
        if (client.readyState !== WebSocket.OPEN) return;
        client.send(JSON.stringify(event));
      };

      const unsubCompany = this.liveEventsService.subscribeCompany(context.companyId, sendEvent);
      const unsubGlobal = this.liveEventsService.subscribeGlobal(sendEvent);

      this.cleanupByClient.set(client, () => {
        unsubCompany();
        unsubGlobal();
      });
      this.aliveByClient.set(client, true);

      client.on('pong', () => {
        this.aliveByClient.set(client, true);
      });

      client.on('close', () => {
        const cleanup = this.cleanupByClient.get(client);
        if (cleanup) cleanup();
        this.cleanupByClient.delete(client);
        this.aliveByClient.delete(client);
      });

      client.on('error', (err: Error) => {
        this.logger.warn(`live websocket client error companyId=${context.companyId}: ${err.message}`);
      });
    });

    // Listen for HTTP upgrade events on the underlying server
    const httpServer = this.httpAdapterHost.httpAdapter.getHttpServer();
    this.upgradeHandler = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      if (!req.url) {
        socket.destroy();
        return;
      }

      const url = new URL(req.url, 'http://localhost');
      const companyId = parseCompanyId(url.pathname);
      if (!companyId) {
        // Not our path — let other upgrade handlers (if any) deal with it
        return;
      }

      void this.authorizeUpgrade(req, companyId, url)
        .then((context) => {
          if (!context) {
            rejectUpgrade(socket, '403 Forbidden', 'forbidden');
            return;
          }

          // Attach context to the request for the connection handler
          (req as IncomingMessage & { __upgradeCtx?: UpgradeContext }).__upgradeCtx = context;

          this.wss!.handleUpgrade(req, socket, head, (ws) => {
            this.wss!.emit('connection', ws, req);
          });
        })
        .catch((err) => {
          this.logger.error(`failed websocket upgrade authorization: ${(err as Error).message}`);
          rejectUpgrade(socket, '500 Internal Server Error', 'upgrade failed');
        });
    };

    httpServer.on('upgrade', this.upgradeHandler);
    this.logger.log('Live events WebSocket server initialized');
  }

  onModuleDestroy(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }

    if (this.upgradeHandler) {
      const httpServer = this.httpAdapterHost.httpAdapter.getHttpServer();
      httpServer.removeListener('upgrade', this.upgradeHandler);
      this.upgradeHandler = null;
    }

    if (this.wss) {
      this.wss.close();
      this.wss = null;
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
