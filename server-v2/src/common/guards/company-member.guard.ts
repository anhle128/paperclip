import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { REQUEST_ACTOR_KEY, type Actor } from '../types/index.js';

/**
 * Guard that validates the requesting actor has access to the target company.
 *
 * Extracts companyId from route params (:companyId). For entity-scoped routes
 * (e.g. /secrets/:id), controllers should call the static helper assertCompanyAccess()
 * after resolving the entity's companyId.
 *
 * Authorization logic (ports assertCompanyAccess from old server routes/authz.ts):
 * - actor.type "none" → 401 Unauthorized
 * - actor.type "agent" → companyId must match actor.companyId exactly
 * - actor.type "board" + local_implicit or instanceAdmin → allowed
 * - actor.type "board" otherwise → companyId must be in actor.companyIds
 */
@Injectable()
export class CompanyMemberGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const actor: Actor | undefined = request[REQUEST_ACTOR_KEY];
    const companyId: string | undefined = request.params?.companyId;

    if (!actor || actor.type === 'none') {
      throw new UnauthorizedException('Authentication required');
    }

    // If no companyId in route params, skip (entity-scoped routes handle this in controller)
    if (!companyId) {
      return true;
    }

    CompanyMemberGuard.assertCompanyAccess(actor, companyId);
    return true;
  }

  /**
   * Static helper for controllers that need to check company access
   * after resolving an entity's companyId (e.g. /secrets/:id routes).
   */
  static assertCompanyAccess(actor: Actor, companyId: string): void {
    if (actor.type === 'none') {
      throw new UnauthorizedException('Authentication required');
    }

    if (actor.type === 'agent') {
      if (actor.companyId !== companyId) {
        throw new ForbiddenException('Agent key cannot access another company');
      }
      return;
    }

    // Board actors: local_implicit and instance admins bypass membership check
    if (actor.source === 'local_implicit' || actor.isInstanceAdmin) {
      return;
    }

    const allowedCompanies = actor.companyIds ?? [];
    if (!allowedCompanies.includes(companyId)) {
      throw new ForbiddenException('User does not have access to this company');
    }
  }
}
