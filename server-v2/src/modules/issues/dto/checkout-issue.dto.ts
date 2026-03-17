import { checkoutIssueSchema } from '@paperclipai/shared';
import type { z } from 'zod';

export { checkoutIssueSchema };
export type CheckoutIssueDto = z.infer<typeof checkoutIssueSchema>;
