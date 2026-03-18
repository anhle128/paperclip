import { addIssueCommentSchema } from '@paperclipai/shared';
import type { z } from 'zod';

export { addIssueCommentSchema };
export type AddIssueCommentDto = z.infer<typeof addIssueCommentSchema>;
