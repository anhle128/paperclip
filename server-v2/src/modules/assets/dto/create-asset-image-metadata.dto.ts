import { createAssetImageMetadataSchema } from '@paperclipai/shared';
import type { z } from 'zod';

export { createAssetImageMetadataSchema };
export type CreateAssetImageMetadataDto = z.infer<typeof createAssetImageMetadataSchema>;
