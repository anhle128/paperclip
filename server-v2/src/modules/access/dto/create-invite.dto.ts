import { createCompanyInviteSchema, createOpenClawInvitePromptSchema } from '@paperclipai/shared';
import type { z } from 'zod';

export { createCompanyInviteSchema, createOpenClawInvitePromptSchema };

export type CreateInviteDto = z.infer<typeof createCompanyInviteSchema>;
export type CreateOpenClawInvitePromptDto = z.infer<typeof createOpenClawInvitePromptSchema>;
