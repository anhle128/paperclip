import { z } from 'zod';

export const createActivitySchema = z.object({
  actorType: z.enum(['agent', 'user', 'system']).optional().default('system'),
  actorId: z.string().min(1),
  action: z.string().min(1),
  entityType: z.string().min(1),
  entityId: z.string().min(1),
  agentId: z.string().uuid().optional().nullable(),
  details: z.record(z.unknown()).optional().nullable(),
});

export type CreateActivityDto = z.infer<typeof createActivitySchema>;
