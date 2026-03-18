import { describe, expect, it } from 'vitest';
import { ForbiddenException } from '@nestjs/common';

import { BoardMutationGuard } from '../common/guards/board-mutation.guard.js';
import { REQUEST_ACTOR_KEY } from '../common/types/index.js';

function makeContext(actor?: Record<string, unknown>) {
  const request: Record<string, unknown> = {};
  if (actor) request[REQUEST_ACTOR_KEY] = actor;
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as any;
}

describe('BoardMutationGuard', () => {
  const guard = new BoardMutationGuard();

  it('allows board actor', () => {
    const ctx = makeContext({ type: 'board', userId: 'board', source: 'session' });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('blocks agent actor', () => {
    const ctx = makeContext({ type: 'agent', agentId: 'agent-1' });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('blocks when no actor present', () => {
    const ctx = makeContext();
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('allows local_implicit board actor', () => {
    const ctx = makeContext({ type: 'board', userId: 'board', source: 'local_implicit' });
    expect(guard.canActivate(ctx)).toBe(true);
  });
});
