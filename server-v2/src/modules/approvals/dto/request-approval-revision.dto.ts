import { z } from 'zod';
import { requestApprovalRevisionSchema } from '@paperclipai/shared';

export { requestApprovalRevisionSchema };
export type RequestApprovalRevisionDto = z.infer<typeof requestApprovalRevisionSchema>;
