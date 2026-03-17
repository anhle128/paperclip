import { acceptInviteSchema } from '@paperclipai/shared';
import type { z } from 'zod';

export { acceptInviteSchema };

export type AcceptInviteDto = z.infer<typeof acceptInviteSchema>;
