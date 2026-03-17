import { Global, Module, Inject } from '@nestjs/common';
import { createStorageServiceFromConfig } from '@paperclipai/server/storage';
import type { StorageService } from '@paperclipai/server/storage';
import { APP_CONFIG, type Config } from '../../config/index.js';

/** Injection token for the storage service. */
export const STORAGE_SERVICE = Symbol('STORAGE_SERVICE');

/** Re-export StorageService type for consumers. */
export type { StorageService } from '@paperclipai/server/storage';

/**
 * Global storage module providing StorageService via DI.
 * Bridges old server storage (local_disk / S3) into NestJS.
 */
@Global()
@Module({
  providers: [
    {
      provide: STORAGE_SERVICE,
      useFactory: (config: Config): StorageService =>
        createStorageServiceFromConfig(config),
      inject: [APP_CONFIG],
    },
  ],
  exports: [STORAGE_SERVICE],
})
export class StorageModule {}
