import { z } from 'zod';
import { createCompanySchema } from '@paperclipai/shared';

export { createCompanySchema };
export type CreateCompanyDto = z.infer<typeof createCompanySchema>;
