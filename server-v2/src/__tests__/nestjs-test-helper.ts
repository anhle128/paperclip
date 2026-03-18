import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import request from 'supertest';

import { AppModule } from '../app.module.js';

/** Cached app instance — reused across tests in a single vitest run. */
let app: INestApplication | null = null;
let moduleRef: TestingModule | null = null;

/**
 * Boot (or reuse) the NestJS application via TestingModule.
 * Returns a supertest agent bound to the running HTTP server.
 *
 * Usage:
 * ```ts
 * import { createTestAgent, closeTestApp } from './nestjs-test-helper.js';
 * import { afterAll, describe, it, expect } from 'vitest';
 *
 * afterAll(() => closeTestApp());
 *
 * describe('my route', () => {
 *   it('works', async () => {
 *     const agent = await createTestAgent();
 *     const res = await agent.get('/api/health');
 *     expect(res.status).toBe(200);
 *   });
 * });
 * ```
 */
export async function createTestAgent(): Promise<request.Agent> {
  if (!app) {
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    app.setGlobalPrefix('api', {
      exclude: ['llms/*path', '_plugins/*path'],
    });
    await app.init();
  }

  const httpServer = app.getHttpServer();
  return request.agent(httpServer);
}

/**
 * Return the underlying NestJS app instance (for advanced use cases
 * like resolving providers via `app.get(TOKEN)`).
 */
export function getTestApp(): INestApplication | null {
  return app;
}

/**
 * Shut down the test app. Call in `afterAll()`.
 */
export async function closeTestApp(): Promise<void> {
  if (app) {
    await app.close();
    app = null;
    moduleRef = null;
  }
}
