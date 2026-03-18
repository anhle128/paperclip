import { BadRequestException } from '@nestjs/common';

import { documents, issueDocuments } from '@paperclipai/db';
import { issueDocumentKeySchema } from '@paperclipai/shared';

/** Shared select columns for document queries (issueDocuments + documents join). */
export const docSelectColumns = {
  id: documents.id,
  companyId: documents.companyId,
  issueId: issueDocuments.issueId,
  key: issueDocuments.key,
  title: documents.title,
  format: documents.format,
  latestBody: documents.latestBody,
  latestRevisionId: documents.latestRevisionId,
  latestRevisionNumber: documents.latestRevisionNumber,
  createdByAgentId: documents.createdByAgentId,
  createdByUserId: documents.createdByUserId,
  updatedByAgentId: documents.updatedByAgentId,
  updatedByUserId: documents.updatedByUserId,
  createdAt: documents.createdAt,
  updatedAt: documents.updatedAt,
} as const;

export function mapDocRow(row: Record<string, unknown>, includeBody: boolean) {
  return {
    id: row.id,
    companyId: row.companyId,
    issueId: row.issueId,
    key: row.key,
    title: row.title,
    format: row.format,
    ...(includeBody ? { body: row.latestBody } : {}),
    latestRevisionId: (row.latestRevisionId as string | null) ?? null,
    latestRevisionNumber: row.latestRevisionNumber,
    createdByAgentId: row.createdByAgentId,
    createdByUserId: row.createdByUserId,
    updatedByAgentId: row.updatedByAgentId,
    updatedByUserId: row.updatedByUserId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function parseDocKey(raw: string): string {
  const parsed = issueDocumentKeySchema.safeParse(String(raw ?? '').trim().toLowerCase());
  if (!parsed.success) {
    throw new BadRequestException({ error: 'Invalid document key', details: parsed.error.issues });
  }
  return parsed.data;
}

export function isUniqueViolation(error: unknown): boolean {
  return !!error && typeof error === 'object' && 'code' in error && (error as { code?: string }).code === '23505';
}
