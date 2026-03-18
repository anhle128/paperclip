import { Inject, Injectable, NotFoundException, ConflictException } from '@nestjs/common';

import type { Db } from '@paperclipai/db';
import { documents, documentRevisions, issueDocuments, issues } from '@paperclipai/db';
import { and, asc, desc, eq } from 'drizzle-orm';
import { logActivity } from '@paperclipai/server/services/activity-log';

import { DATABASE } from '../../infrastructure/database/index.js';
import type { Actor } from '../../common/types/actor.types.js';
import type { UpsertIssueDocumentDto } from './dto/upsert-issue-document.dto.js';
import { docSelectColumns, mapDocRow, parseDocKey, isUniqueViolation } from './issues-documents.helpers.js';

@Injectable()
export class IssuesDocumentsService {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  /** List all documents for an issue. */
  async listDocuments(issueId: string) {
    const rows = await this.db
      .select(docSelectColumns)
      .from(issueDocuments)
      .innerJoin(documents, eq(issueDocuments.documentId, documents.id))
      .where(eq(issueDocuments.issueId, issueId))
      .orderBy(asc(issueDocuments.key), desc(documents.updatedAt));
    return rows.map((r) => mapDocRow(r as unknown as Record<string, unknown>, true));
  }

  /** Get a single document by key. */
  async getDocumentByKey(issueId: string, rawKey: string) {
    const key = parseDocKey(rawKey);
    const row = await this.db
      .select(docSelectColumns)
      .from(issueDocuments)
      .innerJoin(documents, eq(issueDocuments.documentId, documents.id))
      .where(and(eq(issueDocuments.issueId, issueId), eq(issueDocuments.key, key)))
      .then((rows) => rows[0] ?? null);
    return row ? mapDocRow(row as unknown as Record<string, unknown>, true) : null;
  }

  /** List revisions for a document by key. */
  async listRevisions(issueId: string, rawKey: string) {
    const key = parseDocKey(rawKey);
    return this.db
      .select({
        id: documentRevisions.id,
        companyId: documentRevisions.companyId,
        documentId: documentRevisions.documentId,
        issueId: issueDocuments.issueId,
        key: issueDocuments.key,
        revisionNumber: documentRevisions.revisionNumber,
        body: documentRevisions.body,
        changeSummary: documentRevisions.changeSummary,
        createdByAgentId: documentRevisions.createdByAgentId,
        createdByUserId: documentRevisions.createdByUserId,
        createdAt: documentRevisions.createdAt,
      })
      .from(issueDocuments)
      .innerJoin(documents, eq(issueDocuments.documentId, documents.id))
      .innerJoin(documentRevisions, eq(documentRevisions.documentId, documents.id))
      .where(and(eq(issueDocuments.issueId, issueId), eq(issueDocuments.key, key)))
      .orderBy(desc(documentRevisions.revisionNumber));
  }

  /** Upsert a document — create or update with revision tracking. */
  async upsertDocument(
    issueId: string,
    rawKey: string,
    dto: UpsertIssueDocumentDto,
    actor: Actor,
  ): Promise<{ created: boolean; document: Record<string, unknown>; companyId: string }> {
    const key = parseDocKey(rawKey);
    const issue = await this.db
      .select({ id: issues.id, companyId: issues.companyId })
      .from(issues)
      .where(eq(issues.id, issueId))
      .then((rows) => rows[0] ?? null);
    if (!issue) throw new NotFoundException('Issue not found');

    const agentId = actor.agentId ?? null;
    const userId = actor.type !== 'agent' ? (actor.userId ?? null) : null;

    try {
      const result = await this.db.transaction(async (tx) => {
        const now = new Date();
        const existing = await tx
          .select(docSelectColumns)
          .from(issueDocuments)
          .innerJoin(documents, eq(issueDocuments.documentId, documents.id))
          .where(and(eq(issueDocuments.issueId, issue.id), eq(issueDocuments.key, key)))
          .then((rows) => rows[0] ?? null);

        if (existing) return this.updateExisting(tx, existing, dto, issue, key, agentId, userId, now);
        return this.createNew(tx, dto, issue, key, agentId, userId, now);
      });
      return { ...result, companyId: issue.companyId };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException({ error: 'Document key already exists on this issue', key });
      }
      throw error;
    }
  }

  /** Delete a document by key. Returns removed doc or null. */
  async deleteDocument(
    issueId: string,
    rawKey: string,
  ): Promise<{ removed: Record<string, unknown>; companyId: string } | null> {
    const key = parseDocKey(rawKey);
    return this.db.transaction(async (tx) => {
      const existing = await tx
        .select(docSelectColumns)
        .from(issueDocuments)
        .innerJoin(documents, eq(issueDocuments.documentId, documents.id))
        .where(and(eq(issueDocuments.issueId, issueId), eq(issueDocuments.key, key)))
        .then((rows) => rows[0] ?? null);
      if (!existing) return null;

      await tx.delete(issueDocuments).where(eq(issueDocuments.documentId, existing.id));
      await tx.delete(documents).where(eq(documents.id, existing.id));

      return {
        removed: { ...existing, body: existing.latestBody, latestRevisionId: existing.latestRevisionId ?? null },
        companyId: existing.companyId,
      };
    });
  }

  /** Log activity for document operations. */
  async logDocumentActivity(
    companyId: string,
    issueId: string,
    action: string,
    details: Record<string, unknown>,
    actor: Actor,
  ) {
    await logActivity(this.db, {
      companyId,
      actorType: actor.type === 'agent' ? ('agent' as const) : ('user' as const),
      actorId: actor.type === 'agent' ? (actor.agentId ?? 'unknown-agent') : (actor.userId ?? 'board'),
      agentId: actor.agentId,
      runId: actor.runId,
      action,
      entityType: 'issue',
      entityId: issueId,
      details,
    });
  }

  // -- Private transaction helpers --

  private async updateExisting(
    tx: Parameters<Parameters<Db['transaction']>[0]>[0],
    existing: { id: string; latestRevisionId: string | null; latestRevisionNumber: number; [k: string]: unknown },
    dto: UpsertIssueDocumentDto,
    issue: { id: string; companyId: string },
    key: string,
    agentId: string | null,
    userId: string | null,
    now: Date,
  ) {
    if (!dto.baseRevisionId) {
      throw new ConflictException({ error: 'Document update requires baseRevisionId', currentRevisionId: existing.latestRevisionId });
    }
    if (dto.baseRevisionId !== existing.latestRevisionId) {
      throw new ConflictException({ error: 'Document was updated by someone else', currentRevisionId: existing.latestRevisionId });
    }

    const nextRev = existing.latestRevisionNumber + 1;
    const [revision] = await tx.insert(documentRevisions).values({
      companyId: issue.companyId, documentId: existing.id, revisionNumber: nextRev,
      body: dto.body, changeSummary: dto.changeSummary ?? null, createdByAgentId: agentId, createdByUserId: userId, createdAt: now,
    }).returning();

    await tx.update(documents).set({
      title: dto.title ?? null, format: dto.format, latestBody: dto.body,
      latestRevisionId: revision.id, latestRevisionNumber: nextRev,
      updatedByAgentId: agentId, updatedByUserId: userId, updatedAt: now,
    }).where(eq(documents.id, existing.id));

    await tx.update(issueDocuments).set({ updatedAt: now }).where(eq(issueDocuments.documentId, existing.id));

    return {
      created: false as const,
      document: {
        ...existing, title: dto.title ?? null, format: dto.format, body: dto.body,
        latestRevisionId: revision.id, latestRevisionNumber: nextRev,
        updatedByAgentId: agentId, updatedByUserId: userId, updatedAt: now,
      },
    };
  }

  private async createNew(
    tx: Parameters<Parameters<Db['transaction']>[0]>[0],
    dto: UpsertIssueDocumentDto,
    issue: { id: string; companyId: string },
    key: string,
    agentId: string | null,
    userId: string | null,
    now: Date,
  ) {
    if (dto.baseRevisionId) {
      throw new ConflictException({ error: 'Document does not exist yet', key });
    }

    const [document] = await tx.insert(documents).values({
      companyId: issue.companyId, title: dto.title ?? null, format: dto.format,
      latestBody: dto.body, latestRevisionId: null, latestRevisionNumber: 1,
      createdByAgentId: agentId, createdByUserId: userId,
      updatedByAgentId: agentId, updatedByUserId: userId, createdAt: now, updatedAt: now,
    }).returning();

    const [revision] = await tx.insert(documentRevisions).values({
      companyId: issue.companyId, documentId: document.id, revisionNumber: 1,
      body: dto.body, changeSummary: dto.changeSummary ?? null,
      createdByAgentId: agentId, createdByUserId: userId, createdAt: now,
    }).returning();

    await tx.update(documents).set({ latestRevisionId: revision.id }).where(eq(documents.id, document.id));

    await tx.insert(issueDocuments).values({
      companyId: issue.companyId, issueId: issue.id, documentId: document.id, key, createdAt: now, updatedAt: now,
    });

    return {
      created: true as const,
      document: {
        id: document.id, companyId: issue.companyId, issueId: issue.id, key,
        title: document.title, format: document.format, body: document.latestBody,
        latestRevisionId: revision.id, latestRevisionNumber: 1,
        createdByAgentId: document.createdByAgentId, createdByUserId: document.createdByUserId,
        updatedByAgentId: document.updatedByAgentId, updatedByUserId: document.updatedByUserId,
        createdAt: document.createdAt, updatedAt: document.updatedAt,
      },
    };
  }
}
