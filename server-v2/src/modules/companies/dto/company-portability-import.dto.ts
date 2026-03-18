import { companyPortabilityPreviewSchema, companyPortabilityImportSchema } from '@paperclipai/shared';
import type { z } from 'zod';

export { companyPortabilityPreviewSchema, companyPortabilityImportSchema };
export type CompanyPortabilityPreviewDto = z.infer<typeof companyPortabilityPreviewSchema>;
export type CompanyPortabilityImportDto = z.infer<typeof companyPortabilityImportSchema>;
