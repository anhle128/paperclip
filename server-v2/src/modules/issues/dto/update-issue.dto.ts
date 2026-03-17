import { z } from 'zod';
import { updateIssueSchema } from '@paperclipai/shared';

export { updateIssueSchema };
export type UpdateIssueDto = z.infer<typeof updateIssueSchema>;
