import { z } from 'zod';
import { linkIssueApprovalSchema } from '@paperclipai/shared';

export { linkIssueApprovalSchema };
export type LinkIssueApprovalDto = z.infer<typeof linkIssueApprovalSchema>;
