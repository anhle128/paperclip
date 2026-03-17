import { Inject, Injectable, type OnModuleInit, type OnModuleDestroy } from '@nestjs/common';
import type { Db } from '@paperclipai/db';
import { heartbeatService } from '@paperclipai/server/services/heartbeat';
import { reconcilePersistedRuntimeServicesOnStartup } from '@paperclipai/server/services/workspace-runtime';
import { DATABASE } from '../database/index.js';
import { APP_CONFIG, type Config } from '../../config/index.js';

/**
 * NestJS wrapper around the old server's heartbeatService factory.
 *
 * On module init:
 * 1. Reconciles persisted runtime services (marks stale local_process services as stopped)
 * 2. Reaps orphaned running heartbeat runs
 * 3. Resumes any queued runs from previous process
 * 4. Starts the heartbeat scheduler interval (if enabled)
 */
@Injectable()
export class HeartbeatService implements OnModuleInit, OnModuleDestroy {
  private intervalHandle: ReturnType<typeof setInterval> | null = null;
  private readonly logger = console;

  constructor(
    @Inject(DATABASE) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: Config,
  ) {}

  async onModuleInit(): Promise<void> {
    // Reconcile persisted runtime services from a previous server process
    try {
      const result = await reconcilePersistedRuntimeServicesOnStartup(this.db);
      if (result.reconciled > 0) {
        this.logger.warn(
          `[HeartbeatService] reconciled ${result.reconciled} persisted runtime services from a previous server process`,
        );
      }
    } catch (err) {
      this.logger.error('[HeartbeatService] startup reconciliation of persisted runtime services failed', err);
    }

    if (!this.config.heartbeatSchedulerEnabled) {
      return;
    }

    const heartbeat = heartbeatService(this.db);

    // Reap orphaned running runs at startup, then resume any queued runs
    try {
      await heartbeat.reapOrphanedRuns();
      await heartbeat.resumeQueuedRuns();
    } catch (err) {
      this.logger.error('[HeartbeatService] startup heartbeat recovery failed', err);
    }

    // Start the heartbeat scheduler interval
    const intervalMs = this.config.heartbeatSchedulerIntervalMs;
    this.intervalHandle = setInterval(() => {
      void heartbeat
        .tickTimers(new Date())
        .then((result) => {
          if (result.enqueued > 0) {
            this.logger.info(`[HeartbeatService] heartbeat timer tick enqueued ${result.enqueued} runs`);
          }
        })
        .catch((err) => {
          this.logger.error('[HeartbeatService] heartbeat timer tick failed', err);
        });

      // Periodically reap orphaned runs (5-min staleness) and resume queued work
      void heartbeat
        .reapOrphanedRuns({ staleThresholdMs: 5 * 60 * 1000 })
        .then(() => heartbeat.resumeQueuedRuns())
        .catch((err) => {
          this.logger.error('[HeartbeatService] periodic heartbeat recovery failed', err);
        });
    }, intervalMs);
  }

  onModuleDestroy(): void {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
  }
}
