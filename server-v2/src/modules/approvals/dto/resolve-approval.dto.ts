import { z } from 'zod';
import { resolveApprovalSchema } from '@paperclipai/shared';

export { resolveApprovalSchema };
export type ResolveApprovalDto = z.infer<typeof resolveApprovalSchema>;
