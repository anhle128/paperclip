import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { eq, and, desc } from 'drizzle-orm';
import { issues, assets, issueAttachments, issueComments } from '@paperclipai/db';

import { DATABASE } from './database.module.js';
import type { Db } from '@paperclipai/db';
import type { IssueAttachment, CreateAttachmentInput } from '../../core/ports/issue.repository.js';

/** Shared select shape for attachment queries (issueAttachments JOIN assets). */
const attachmentSelectShape = {
  id: issueAttachments.id,
  companyId: issueAttachments.companyId,
  issueId: issueAttachments.issueId,
  issueCommentId: issueAttachments.issueCommentId,
  assetId: issueAttachments.assetId,
  provider: assets.provider,
  objectKey: assets.objectKey,
  contentType: assets.contentType,
  byteSize: assets.byteSize,
  sha256: assets.sha256,
  originalFilename: assets.originalFilename,
  createdByAgentId: assets.createdByAgentId,
  createdByUserId: assets.createdByUserId,
  createdAt: issueAttachments.createdAt,
  updatedAt: issueAttachments.updatedAt,
} as const;

/**
 * Issue attachment CRUD operations extracted from the main issue repository
 * to keep file sizes manageable.
 */
@Injectable()
export class DrizzleIssueAttachmentRepository {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  async listAttachments(issueId: string): Promise<IssueAttachment[]> {
    return this.db
      .select(attachmentSelectShape)
      .from(issueAttachments)
      .innerJoin(assets, eq(issueAttachments.assetId, assets.id))
      .where(eq(issueAttachments.issueId, issueId))
      .orderBy(desc(issueAttachments.createdAt)) as unknown as Promise<IssueAttachment[]>;
  }

  async getAttachmentById(id: string): Promise<IssueAttachment | null> {
    const row = await this.db
      .select(attachmentSelectShape)
      .from(issueAttachments)
      .innerJoin(assets, eq(issueAttachments.assetId, assets.id))
      .where(eq(issueAttachments.id, id))
      .then((rows) => rows[0] ?? null);
    return row as IssueAttachment | null;
  }

  async createAttachment(input: CreateAttachmentInput): Promise<IssueAttachment> {
    const issue = await this.db
      .select({ id: issues.id, companyId: issues.companyId })
      .from(issues)
      .where(eq(issues.id, input.issueId))
      .then((rows) => rows[0] ?? null);
    if (!issue) throw new NotFoundException('Issue not found');

    if (input.issueCommentId) {
      const comment = await this.db
        .select({
          id: issueComments.id,
          companyId: issueComments.companyId,
          issueId: issueComments.issueId,
        })
        .from(issueComments)
        .where(eq(issueComments.id, input.issueCommentId))
        .then((rows) => rows[0] ?? null);
      if (!comment) throw new NotFoundException('Issue comment not found');
      if (comment.companyId !== issue.companyId || comment.issueId !== issue.id) {
        throw new UnprocessableEntityException(
          'Attachment comment must belong to same issue and company',
        );
      }
    }

    return this.db.transaction(async (tx) => {
      const [asset] = await tx
        .insert(assets)
        .values({
          companyId: issue.companyId,
          provider: input.provider,
          objectKey: input.objectKey,
          contentType: input.contentType,
          byteSize: input.byteSize,
          sha256: input.sha256,
          originalFilename: input.originalFilename ?? null,
          createdByAgentId: input.createdByAgentId ?? null,
          createdByUserId: input.createdByUserId ?? null,
        })
        .returning();

      const [attachment] = await tx
        .insert(issueAttachments)
        .values({
          companyId: issue.companyId,
          issueId: issue.id,
          assetId: asset.id,
          issueCommentId: input.issueCommentId ?? null,
        })
        .returning();

      return {
        id: attachment.id,
        companyId: attachment.companyId,
        issueId: attachment.issueId,
        issueCommentId: attachment.issueCommentId,
        assetId: attachment.assetId,
        provider: asset.provider,
        objectKey: asset.objectKey,
        contentType: asset.contentType,
        byteSize: asset.byteSize,
        sha256: asset.sha256,
        originalFilename: asset.originalFilename,
        createdByAgentId: asset.createdByAgentId,
        createdByUserId: asset.createdByUserId,
        createdAt: attachment.createdAt,
        updatedAt: attachment.updatedAt,
      } as IssueAttachment;
    });
  }

  async removeAttachment(id: string): Promise<IssueAttachment | null> {
    return this.db.transaction(async (tx) => {
      const existing = await tx
        .select(attachmentSelectShape)
        .from(issueAttachments)
        .innerJoin(assets, eq(issueAttachments.assetId, assets.id))
        .where(eq(issueAttachments.id, id))
        .then((rows) => rows[0] ?? null);
      if (!existing) return null;

      await tx.delete(issueAttachments).where(eq(issueAttachments.id, id));
      await tx.delete(assets).where(eq(assets.id, existing.assetId));
      return existing as unknown as IssueAttachment;
    });
  }
}
