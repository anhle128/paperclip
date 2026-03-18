import { Inject, Injectable } from '@nestjs/common';
import {
  inspectMigrations,
  applyPendingMigrations,
  reconcilePendingMigrationHistory,
} from '@paperclipai/db';

import { DATABASE_CONNECTION_STRING } from '../database/index.js';

export type MigrationSummary =
  | 'skipped'
  | 'already applied'
  | 'applied (empty database)'
  | 'applied (pending migrations)';

/**
 * Handles database migration checks and application during startup.
 * Mirrors the old server's ensureMigrations() logic.
 */
@Injectable()
export class MigrationService {
  private summary: MigrationSummary = 'skipped';

  constructor(
    @Inject(DATABASE_CONNECTION_STRING) private readonly connectionString: string,
  ) {}

  /** Returns the migration summary after run() has completed. */
  get migrationSummary(): MigrationSummary {
    return this.summary;
  }

  /**
   * Inspect and apply pending migrations.
   * @param autoApply - if true, skip interactive prompt and apply automatically
   */
  async run(autoApply = false): Promise<MigrationSummary> {
    const label = 'server-v2';
    let state = await inspectMigrations(this.connectionString);

    // Attempt to repair drifted migration history
    if (state.status === 'needsMigrations' && state.reason === 'pending-migrations') {
      const repair = await reconcilePendingMigrationHistory(this.connectionString);
      if (repair.repairedMigrations.length > 0) {
        console.warn(
          `[MigrationService] ${label} had drifted migration history; repaired ${repair.repairedMigrations.length} entries`,
        );
        state = await inspectMigrations(this.connectionString);
        if (state.status === 'upToDate') {
          this.summary = 'already applied';
          return this.summary;
        }
      }
    }

    if (state.status === 'upToDate') {
      this.summary = 'already applied';
      return this.summary;
    }

    // For server-v2, auto-apply by default (no interactive prompt)
    const shouldApply = autoApply || true;
    if (!shouldApply) {
      throw new Error(
        `${label} has pending migrations (${this.formatPending(state.pendingMigrations)}). ` +
        'Refusing to start against a stale schema. Run pnpm db:migrate or set PAPERCLIP_MIGRATION_AUTO_APPLY=true.',
      );
    }

    console.log(`[MigrationService] Applying ${state.pendingMigrations.length} pending migrations for ${label}`);
    await applyPendingMigrations(this.connectionString);
    this.summary = 'applied (pending migrations)';
    return this.summary;
  }

  private formatPending(migrations: string[]): string {
    if (migrations.length === 0) return 'none';
    return migrations.length > 3
      ? `${migrations.slice(0, 3).join(', ')} (+${migrations.length - 3} more)`
      : migrations.join(', ');
  }
}
