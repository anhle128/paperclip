import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { Db } from '@paperclipai/db';
import { assets } from '@paperclipai/db';

import { DATABASE } from './database.module.js';
import type { IAssetRepository } from '../../core/ports/asset.repository.js';
import type { Asset } from '../../core/entities/asset.entity.js';

@Injectable()
export class DrizzleAssetRepository implements IAssetRepository {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  async findByCompany(companyId: string): Promise<Asset[]> {
    return this.db
      .select()
      .from(assets)
      .where(eq(assets.companyId, companyId));
  }

  async findById(id: string): Promise<Asset | null> {
    const rows = await this.db
      .select()
      .from(assets)
      .where(eq(assets.id, id));
    return rows[0] ?? null;
  }

  async create(data: Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>): Promise<Asset> {
    const rows = await this.db
      .insert(assets)
      .values(data)
      .returning();
    return rows[0];
  }

  async delete(id: string): Promise<boolean> {
    const rows = await this.db
      .delete(assets)
      .where(eq(assets.id, id))
      .returning({ id: assets.id });
    return rows.length > 0;
  }
}
