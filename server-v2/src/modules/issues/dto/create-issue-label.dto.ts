import { createIssueLabelSchema } from '@paperclipai/shared';
import type { z } from 'zod';

export { createIssueLabelSchema };
export type CreateIssueLabelDto = z.infer<typeof createIssueLabelSchema>;
