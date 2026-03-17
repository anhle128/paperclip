import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';

import { REQUEST_ACTOR_KEY, type Actor } from '../types/index.js';

/**
 * Guard that ensures only board actors can perform mutations.
 * Apply with @UseGuards(BoardMutationGuard) on mutation endpoints (POST, PATCH, DELETE).
 *
 * Ports assertBoard() from old server routes/authz.ts.
 */
@Injectable()
export class BoardMutationGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const actor: Actor | undefined = request[REQUEST_ACTOR_KEY];

    if (!actor || actor.type !== 'board') {
      throw new ForbiddenException('Board access required');
    }

    return true;
  }
}
