import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { Db } from '@paperclipai/db';
import { goals } from '@paperclipai/db';

import { DATABASE } from './database.module.js';
import type { IGoalRepository } from '../../core/ports/index.js';
import type { Goal } from '../../core/entities/goal.entity.js';

@Injectable()
export class DrizzleGoalRepository implements IGoalRepository {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  async findByCompany(companyId: string): Promise<Goal[]> {
    return this.db.select().from(goals).where(eq(goals.companyId, companyId));
  }

  async findById(id: string): Promise<Goal | null> {
    return this.db
      .select()
      .from(goals)
      .where(eq(goals.id, id))
      .then((rows) => rows[0] ?? null);
  }

  async create(data: Omit<Goal, 'id' | 'createdAt' | 'updatedAt'>): Promise<Goal> {
    return this.db
      .insert(goals)
      .values(data)
      .returning()
      .then((rows) => rows[0]);
  }

  async update(id: string, data: Partial<Goal>): Promise<Goal | null> {
    return this.db
      .update(goals)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(goals.id, id))
      .returning()
      .then((rows) => rows[0] ?? null);
  }

  async delete(id: string): Promise<boolean> {
    const rows = await this.db
      .delete(goals)
      .where(eq(goals.id, id))
      .returning();
    return rows.length > 0;
  }
}
