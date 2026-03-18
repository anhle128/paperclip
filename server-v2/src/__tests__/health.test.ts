import { afterAll, describe, expect, it } from 'vitest';

import { createTestAgent, closeTestApp } from './nestjs-test-helper.js';

afterAll(() => closeTestApp());

describe('GET /api/health', () => {
  it('returns 200 with status ok', async () => {
    const agent = await createTestAgent();
    const res = await agent.get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok' });
  });
});
