import { Module } from '@nestjs/common';
import { MigrationService } from './migration.service.js';
import { StartupLifecycleService } from './startup-lifecycle.service.js';

/**
 * Startup module that orchestrates server-v2 initialization:
 * - Migration checks and application
 * - Deployment mode validation
 * - Startup banner printing
 *
 * Depends on DatabaseModule (for DATABASE_CONNECTION_STRING)
 * and AuthModule (for AUTH_READY) being already loaded as global modules.
 */
@Module({
  providers: [MigrationService, StartupLifecycleService],
  exports: [MigrationService],
})
export class StartupModule {}
