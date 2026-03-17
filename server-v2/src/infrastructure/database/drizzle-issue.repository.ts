import { Inject, Injectable } from '@nestjs/common';
import { eq, and, isNull } from 'drizzle-orm';
import { issues } from '@paperclipai/db';

import { DATABASE } from './database.module.js';
import type { Db } from '@paperclipai/db';
import type { Issue } from '../../core/entities/issue.entity.js';
import type { IIssueRepository } from '../../core/ports/issue.repository.js';

@Injectable()
export class DrizzleIssueRepository implements IIssueRepository {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  async findByCompany(companyId: string): Promise<Issue[]> {
    return this.db
      .select()
      .from(issues)
      .where(and(eq(issues.companyId, companyId), isNull(issues.hiddenAt))) as Promise<Issue[]>;
  }

  async findById(id: string): Promise<Issue | null> {
    const rows = await this.db
      .select()
      .from(issues)
      .where(eq(issues.id, id));
    return (rows[0] as Issue) ?? null;
  }

  async findByIdentifier(identifier: string): Promise<Issue | null> {
    const rows = await this.db
      .select()
      .from(issues)
      .where(eq(issues.identifier, identifier));
    return (rows[0] as Issue) ?? null;
  }

  async create(data: Omit<Issue, 'id' | 'createdAt' | 'updatedAt'>): Promise<Issue> {
    const rows = await this.db.insert(issues).values(data).returning();
    return rows[0] as Issue;
  }

  async update(id: string, data: Partial<Issue>): Promise<Issue | null> {
    const rows = await this.db
      .update(issues)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(issues.id, id))
      .returning();
    return (rows[0] as Issue) ?? null;
  }

  async delete(id: string): Promise<boolean> {
    const rows = await this.db
      .delete(issues)
      .where(eq(issues.id, id))
      .returning();
    return rows.length > 0;
  }
}
