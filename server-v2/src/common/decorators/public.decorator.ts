import { SetMetadata } from '@nestjs/common';

/** Metadata key for the @Public() decorator. */
export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Marks a route as public — skips ActorGuard auth checks.
 * Use on health endpoints and other unauthenticated routes.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
