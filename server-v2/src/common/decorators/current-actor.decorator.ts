import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { REQUEST_ACTOR_KEY } from '../types/index.js';
import type { Actor } from '../types/index.js';

/**
 * Parameter decorator that extracts the resolved actor from the request.
 * The actor is set by ActorGuard during request processing.
 *
 * Usage: @CurrentActor() actor: Actor
 */
export const CurrentActor = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Actor => {
    const request = ctx.switchToHttp().getRequest();
    return request[REQUEST_ACTOR_KEY] as Actor;
  },
);
