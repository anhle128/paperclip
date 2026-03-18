import { companyPortabilityExportSchema } from '@paperclipai/shared';
import type { z } from 'zod';

export { companyPortabilityExportSchema };
export type CompanyPortabilityExportDto = z.infer<typeof companyPortabilityExportSchema>;
