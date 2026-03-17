import { z } from 'zod';
import { updateCompanySchema } from '@paperclipai/shared';

export { updateCompanySchema };
export type UpdateCompanyDto = z.infer<typeof updateCompanySchema>;
