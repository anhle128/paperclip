import { Inject, Injectable, NotFoundException, ConflictException } from '@nestjs/common';

import { DATABASE } from '../../infrastructure/database/index.js';
import type { Db } from '@paperclipai/db';
import type { Actor } from '../../common/types/actor.types.js';
import type { SecretProvider } from '@paperclipai/shared';
import { SECRET_PROVIDERS } from '@paperclipai/shared';

// Bridge old server secret service and provider registry via sub-exports
import { secretService } from '@paperclipai/server/services/secrets';
import { listSecretProviders } from '@paperclipai/server/secrets/provider-registry';

import type { CreateSecretDto } from './dto/create-secret.dto.js';
import type { RotateSecretDto } from './dto/rotate-secret.dto.js';
import type { UpdateSecretDto } from './dto/update-secret.dto.js';

@Injectable()
export class SecretsService {
  private readonly svc: ReturnType<typeof secretService>;
  private readonly defaultProvider: SecretProvider;

  constructor(@Inject(DATABASE) private readonly db: Db) {
    this.svc = secretService(this.db);
    const configured = process.env.PAPERCLIP_SECRETS_PROVIDER;
    this.defaultProvider = (
      configured && SECRET_PROVIDERS.includes(configured as SecretProvider)
        ? configured
        : 'local_encrypted'
    ) as SecretProvider;
  }

  listProviders() {
    return listSecretProviders();
  }

  list(companyId: string) {
    return this.svc.list(companyId);
  }

  async create(companyId: string, dto: CreateSecretDto, actor: Actor) {
    try {
      return await this.svc.create(
        companyId,
        {
          name: dto.name,
          provider: dto.provider ?? this.defaultProvider,
          value: dto.value,
          description: dto.description,
          externalRef: dto.externalRef,
        },
        { userId: actor.userId ?? 'board', agentId: null },
      );
    } catch (err: any) {
      if (err?.statusCode === 409) throw new ConflictException(err.message);
      throw err;
    }
  }

  async rotate(secretId: string, dto: RotateSecretDto, actor: Actor) {
    const existing = await this.svc.getById(secretId);
    if (!existing) throw new NotFoundException('Secret not found');

    return this.svc.rotate(
      secretId,
      { value: dto.value, externalRef: dto.externalRef },
      { userId: actor.userId ?? 'board', agentId: null },
    );
  }

  async update(secretId: string, dto: UpdateSecretDto) {
    const existing = await this.svc.getById(secretId);
    if (!existing) throw new NotFoundException('Secret not found');

    try {
      const updated = await this.svc.update(secretId, {
        name: dto.name,
        description: dto.description,
        externalRef: dto.externalRef,
      });
      if (!updated) throw new NotFoundException('Secret not found');
      return updated;
    } catch (err: any) {
      if (err?.statusCode === 409) throw new ConflictException(err.message);
      throw err;
    }
  }

  async remove(secretId: string) {
    const existing = await this.svc.getById(secretId);
    if (!existing) throw new NotFoundException('Secret not found');

    const removed = await this.svc.remove(secretId);
    if (!removed) throw new NotFoundException('Secret not found');
    return removed;
  }

  /** Expose getById for company access check in controller */
  getById(secretId: string) {
    return this.svc.getById(secretId);
  }

  /** Normalize adapter config for persistence (resolve secret refs) */
  normalizeAdapterConfigForPersistence(
    companyId: string,
    adapterConfig: Record<string, unknown>,
    opts?: { strictMode?: boolean },
  ) {
    return this.svc.normalizeAdapterConfigForPersistence(companyId, adapterConfig, opts);
  }

  /** Resolve adapter config for runtime (decrypt secret values) */
  resolveAdapterConfigForRuntime(
    companyId: string,
    adapterConfig: Record<string, unknown>,
  ): Promise<{ config: Record<string, unknown>; secretKeys: Set<string> }> {
    return this.svc.resolveAdapterConfigForRuntime(companyId, adapterConfig);
  }
}
