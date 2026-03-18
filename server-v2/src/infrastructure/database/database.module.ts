import { Global, Module } from '@nestjs/common';
import { createDb, type Db } from '@paperclipai/db';

import {
  EmbeddedPostgresService,
  DATABASE_CONNECTION_STRING,
  STARTUP_DB_INFO,
} from './embedded-postgres.service.js';

/** Injection token for the Drizzle database instance. */
export const DATABASE = Symbol('DATABASE');

/**
 * Global database module that provides the Drizzle Db instance via DI.
 *
 * Supports two modes:
 * - External PostgreSQL: when DATABASE_URL / config.databaseUrl is set
 * - Embedded PostgreSQL: falls back to embedded-postgres package when no URL is set.
 *   Can also reuse an already-running embedded PG from the old server.
 *
 * Exports DATABASE (Db), DATABASE_CONNECTION_STRING, and STARTUP_DB_INFO tokens.
 */
@Global()
@Module({
  providers: [
    EmbeddedPostgresService,
    {
      provide: DATABASE_CONNECTION_STRING,
      inject: [EmbeddedPostgresService],
      useFactory: async (epg: EmbeddedPostgresService): Promise<string> => {
        return epg.resolve();
      },
    },
    {
      provide: DATABASE,
      inject: [DATABASE_CONNECTION_STRING],
      useFactory: (connectionString: string): Db => {
        return createDb(connectionString);
      },
    },
    {
      provide: STARTUP_DB_INFO,
      inject: [EmbeddedPostgresService],
      useFactory: (epg: EmbeddedPostgresService) => {
        return epg.dbInfo;
      },
    },
  ],
  exports: [DATABASE, DATABASE_CONNECTION_STRING, STARTUP_DB_INFO, EmbeddedPostgresService],
})
export class DatabaseModule {}
