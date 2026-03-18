/**
 * Adapted from server/src/__tests__/companies-route-path-guard.test.ts
 *
 * Tests that GET /api/companies/issues (missing companyId) returns 400
 * with a clear error message, matching old server behavior.
 */
import { afterAll, describe, expect, it } from 'vitest';

import { createTestAgent, closeTestApp } from './nestjs-test-helper.js';

afterAll(() => closeTestApp());

describe('company routes malformed issue path guard (NestJS)', () => {
  it('returns a clear error when companyId is missing for issues list path', async () => {
    const agent = await createTestAgent();
    const res = await agent.get('/api/companies/issues');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: 'Missing companyId in path. Use /api/companies/{companyId}/issues.',
    });
  });
});
