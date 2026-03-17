import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import { ACCESS_REPO, type IAccessRepository } from '../../../core/ports/access.repository.js';
import type { Actor } from '../../../common/types/actor.types.js';

function isLocalImplicit(actor: Actor): boolean {
  return actor.type === 'board' && actor.source === 'local_implicit';
}

@Injectable()
export class RoleService {
  constructor(
    @Inject(ACCESS_REPO) private readonly repo: IAccessRepository,
  ) {}

  /** Promote a user to instance admin. Requires caller to be instance admin. */
  async promoteInstanceAdmin(userId: string, actor: Actor) {
    await this.assertInstanceAdmin(actor);
    await this.repo.promoteInstanceAdmin(userId);
    return { userId, role: 'instance_admin' };
  }

  /** Demote a user from instance admin. Requires caller to be instance admin. */
  async demoteInstanceAdmin(userId: string, actor: Actor) {
    await this.assertInstanceAdmin(actor);
    const removed = await this.repo.demoteInstanceAdmin(userId);
    if (!removed) throw new NotFoundException('Instance admin role not found');
    return removed;
  }

  /** List company memberships for a user. Requires caller to be instance admin. */
  async listUserCompanyAccess(userId: string, actor: Actor) {
    await this.assertInstanceAdmin(actor);
    return this.repo.listUserCompanyAccess(userId);
  }

  /** Set company access for a user. Requires caller to be instance admin. */
  async setUserCompanyAccess(userId: string, companyIds: string[], actor: Actor) {
    await this.assertInstanceAdmin(actor);
    return this.repo.setUserCompanyAccess(userId, companyIds);
  }

  // ── Private helpers ────────────────────────────────────────────────

  private async assertInstanceAdmin(actor: Actor): Promise<void> {
    if (actor.type === 'none') throw new UnauthorizedException('Authentication required');
    if (actor.type !== 'board') throw new ForbiddenException('Instance admin required');
    if (isLocalImplicit(actor)) return; // local trusted mode always passes
    if (!actor.userId) throw new ForbiddenException('Instance admin required');
    const isAdmin = await this.repo.isInstanceAdmin(actor.userId);
    if (!isAdmin) throw new ForbiddenException('Instance admin required');
  }
}
