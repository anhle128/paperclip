import { z } from 'zod';
import { createApprovalSchema } from '@paperclipai/shared';

export { createApprovalSchema };
export type CreateApprovalDto = z.infer<typeof createApprovalSchema>;
