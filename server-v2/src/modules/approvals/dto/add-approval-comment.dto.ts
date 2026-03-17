import { z } from 'zod';
import { addApprovalCommentSchema } from '@paperclipai/shared';

export { addApprovalCommentSchema };
export type AddApprovalCommentDto = z.infer<typeof addApprovalCommentSchema>;
