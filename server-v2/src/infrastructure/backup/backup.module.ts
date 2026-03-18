import { Global, Module } from '@nestjs/common';
import { DatabaseBackupSchedulerService } from './database-backup-scheduler.service.js';

/**
 * Global backup module providing periodic database backup scheduling.
 *
 * On startup (onModuleInit):
 * - Starts the backup scheduler interval (if config.databaseBackupEnabled)
 *
 * On shutdown (onModuleDestroy):
 * - Clears the scheduler interval
 */
@Global()
@Module({
  providers: [DatabaseBackupSchedulerService],
  exports: [DatabaseBackupSchedulerService],
})
export class BackupModule {}
