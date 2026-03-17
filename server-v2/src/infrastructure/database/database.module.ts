import { Global, Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import { createDb, type Db } from '@paperclipai/db';
import { APP_CONFIG, type Config } from '../../config/index.js';

/** Injection token for the Drizzle database instance. */
export const DATABASE = Symbol('DATABASE');

/**
 * Global database module that provides the Drizzle Db instance via DI.
 * Connection string is resolved from the Config module (databaseUrl field).
 */
@Global()
@Module({
  providers: [
    {
      provide: DATABASE,
      inject: [APP_CONFIG],
      useFactory: (config: Config): Db => {
        const url = config.databaseUrl;
        if (!url) {
          throw new Error(
            'Database URL is not set. Provide it via DATABASE_URL env var or config file.',
          );
        }
        return createDb(url);
      },
    },
  ],
  exports: [DATABASE],
})
export class DatabaseModule {}
