import { z } from 'zod';
import { updateGoalSchema } from '@paperclipai/shared';

export { updateGoalSchema };
export type UpdateGoalDto = z.infer<typeof updateGoalSchema>;
