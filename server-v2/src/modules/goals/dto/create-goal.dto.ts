import { z } from 'zod';
import { createGoalSchema } from '@paperclipai/shared';

export { createGoalSchema };
export type CreateGoalDto = z.infer<typeof createGoalSchema>;
