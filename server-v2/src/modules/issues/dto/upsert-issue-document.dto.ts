import { upsertIssueDocumentSchema } from '@paperclipai/shared';
import type { z } from 'zod';

export { upsertIssueDocumentSchema };
export type UpsertIssueDocumentDto = z.infer<typeof upsertIssueDocumentSchema>;
