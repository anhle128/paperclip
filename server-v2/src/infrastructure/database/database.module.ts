import { Global, Module, type OnModuleDestroy } from '@nestjs/common';
import { createDb, type Db } from '@paperclipai/db';

/** Injection token for the Drizzle database instance. */
export const DATABASE = Symbol('DATABASE');

/**
 * Global database module that provides the Drizzle Db instance via DI.
 * Connection string is resolved from DATABASE_URL env var (same resolution
 * order as old server config.ts: env var → config file → embedded PG fallback).
 */
@Global()
@Module({
  providers: [
    {
      provide: DATABASE,
      useFactory: (): Db => {
        const url = process.env.DATABASE_URL;
        if (!url) {
          throw new Error(
            'DATABASE_URL is not set. Provide it via environment variable or config file.',
          );
        }
        return createDb(url);
      },
    },
  ],
  exports: [DATABASE],
})
export class DatabaseModule {}
