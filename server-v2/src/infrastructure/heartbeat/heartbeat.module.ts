import { Global, Module } from '@nestjs/common';
import { HeartbeatService } from './heartbeat.service.js';

/**
 * Global heartbeat module that wraps the old server's heartbeat execution engine.
 *
 * On startup (onModuleInit):
 * - Reconciles persisted workspace runtime services
 * - Reaps orphaned heartbeat runs and resumes queued runs
 * - Starts the heartbeat scheduler interval (if config.heartbeatSchedulerEnabled)
 *
 * On shutdown (onModuleDestroy):
 * - Clears the scheduler interval
 */
@Global()
@Module({
  providers: [HeartbeatService],
  exports: [HeartbeatService],
})
export class HeartbeatModule {}
