import { Inject, Injectable, type OnModuleInit, type OnModuleDestroy } from '@nestjs/common';
import { runDatabaseBackup, formatDatabaseBackupResult } from '@paperclipai/db';

import { APP_CONFIG, type Config } from '../../config/index.js';
import { DATABASE_CONNECTION_STRING } from '../database/index.js';

/**
 * Periodic database backup scheduler.
 *
 * Mirrors the old server's backup logic (server/src/index.ts):
 * - Runs on a configurable interval (default 60 min)
 * - Skips overlapping runs (in-flight guard)
 * - Prunes old backups per retention policy
 * - Only active when config.databaseBackupEnabled is true
 */
@Injectable()
export class DatabaseBackupSchedulerService implements OnModuleInit, OnModuleDestroy {
  private intervalHandle: ReturnType<typeof setInterval> | null = null;
  private backupInFlight = false;
  private readonly logger = console;

  constructor(
    @Inject(APP_CONFIG) private readonly config: Config,
    @Inject(DATABASE_CONNECTION_STRING) private readonly connectionString: string,
  ) {}

  onModuleInit(): void {
    if (!this.config.databaseBackupEnabled) {
      return;
    }

    const intervalMs = this.config.databaseBackupIntervalMinutes * 60 * 1000;

    this.logger.info(
      `[DatabaseBackupScheduler] enabled (every ${this.config.databaseBackupIntervalMinutes}m, ` +
      `keep ${this.config.databaseBackupRetentionDays}d, dir: ${this.config.databaseBackupDir})`,
    );

    this.intervalHandle = setInterval(() => {
      void this.runScheduledBackup();
    }, intervalMs);
  }

  onModuleDestroy(): void {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
  }

  private async runScheduledBackup(): Promise<void> {
    if (this.backupInFlight) {
      this.logger.warn('[DatabaseBackupScheduler] skipping — previous backup still running');
      return;
    }

    this.backupInFlight = true;
    try {
      const result = await runDatabaseBackup({
        connectionString: this.connectionString,
        backupDir: this.config.databaseBackupDir,
        retentionDays: this.config.databaseBackupRetentionDays,
        filenamePrefix: 'paperclip',
      });
      this.logger.info(
        `[DatabaseBackupScheduler] complete: ${formatDatabaseBackupResult(result)}`,
      );
    } catch (err) {
      this.logger.error('[DatabaseBackupScheduler] failed', err);
    } finally {
      this.backupInFlight = false;
    }
  }
}
