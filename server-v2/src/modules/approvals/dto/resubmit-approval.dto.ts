import { z } from 'zod';
import { resubmitApprovalSchema } from '@paperclipai/shared';

export { resubmitApprovalSchema };
export type ResubmitApprovalDto = z.infer<typeof resubmitApprovalSchema>;
