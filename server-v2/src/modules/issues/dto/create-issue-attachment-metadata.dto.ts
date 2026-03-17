import { createIssueAttachmentMetadataSchema } from '@paperclipai/shared';
import type { z } from 'zod';

export { createIssueAttachmentMetadataSchema };
export type CreateIssueAttachmentMetadataDto = z.infer<typeof createIssueAttachmentMetadataSchema>;
