import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import type { Db } from '@paperclipai/db';
import { labels } from '@paperclipai/db';
import { eq, asc } from 'drizzle-orm';
import { logActivity } from '@paperclipai/server/services/activity-log';

import { DATABASE } from '../../infrastructure/database/index.js';
import type { Actor } from '../../common/types/actor.types.js';
import type { CreateIssueLabelDto } from './dto/create-issue-label.dto.js';

@Injectable()
export class IssuesLabelsService {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  /** List all labels for a company, ordered by name then id. */
  async listLabels(companyId: string) {
    return this.db
      .select()
      .from(labels)
      .where(eq(labels.companyId, companyId))
      .orderBy(asc(labels.name), asc(labels.id));
  }

  /** Create a new label and log the activity. */
  async createLabel(companyId: string, dto: CreateIssueLabelDto, actor: Actor) {
    const [created] = await this.db
      .insert(labels)
      .values({
        companyId,
        name: dto.name.trim(),
        color: dto.color,
      })
      .returning();

    await logActivity(this.db, {
      companyId,
      actorType: actor.type === 'agent' ? ('agent' as const) : ('user' as const),
      actorId: actor.userId ?? 'board',
      agentId: actor.agentId,
      runId: actor.runId,
      action: 'label.created',
      entityType: 'label',
      entityId: created.id,
      details: { name: created.name, color: created.color },
    });

    return created;
  }

  /** Get a label by id, or null if not found. */
  async getLabelById(labelId: string) {
    return this.db
      .select()
      .from(labels)
      .where(eq(labels.id, labelId))
      .then((rows) => rows[0] ?? null);
  }

  /** Delete a label by id after access check is done. Returns the removed label or throws 404. */
  async deleteLabel(labelId: string, actor: Actor) {
    const [removed] = await this.db
      .delete(labels)
      .where(eq(labels.id, labelId))
      .returning();

    if (!removed) {
      throw new NotFoundException('Label not found');
    }

    await logActivity(this.db, {
      companyId: removed.companyId,
      actorType: actor.type === 'agent' ? ('agent' as const) : ('user' as const),
      actorId: actor.userId ?? 'board',
      agentId: actor.agentId,
      runId: actor.runId,
      action: 'label.deleted',
      entityType: 'label',
      entityId: removed.id,
      details: { name: removed.name, color: removed.color },
    });

    return removed;
  }
}
