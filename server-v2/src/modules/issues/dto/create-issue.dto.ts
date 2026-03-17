import { z } from 'zod';
import { createIssueSchema } from '@paperclipai/shared';

export { createIssueSchema };
export type CreateIssueDto = z.infer<typeof createIssueSchema>;
