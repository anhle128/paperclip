import { Global, Module } from '@nestjs/common';
import type { Db } from '@paperclipai/db';
import {
  pluginLoader,
  pluginLifecycleManager,
  createPluginWorkerManager,
  createPluginJobScheduler,
  pluginJobStore,
  createPluginToolDispatcher,
  createPluginEventBus,
  createPluginJobCoordinator,
  type PluginLoader,
  type PluginLifecycleManager,
  type PluginWorkerManager,
  type PluginJobScheduler,
  type PluginJobStore,
  type PluginToolDispatcher,
  type PluginEventBus,
  type PluginJobCoordinator,
} from '@paperclipai/server/services/plugins';
import { DATABASE } from '../database/index.js';

/** DI tokens for plugin system services. */
export const PLUGIN_LOADER = Symbol('PLUGIN_LOADER');
export const PLUGIN_LIFECYCLE_MANAGER = Symbol('PLUGIN_LIFECYCLE_MANAGER');
export const PLUGIN_WORKER_MANAGER = Symbol('PLUGIN_WORKER_MANAGER');
export const PLUGIN_JOB_SCHEDULER = Symbol('PLUGIN_JOB_SCHEDULER');
export const PLUGIN_JOB_STORE = Symbol('PLUGIN_JOB_STORE');
export const PLUGIN_TOOL_DISPATCHER = Symbol('PLUGIN_TOOL_DISPATCHER');
export const PLUGIN_EVENT_BUS = Symbol('PLUGIN_EVENT_BUS');
export const PLUGIN_JOB_COORDINATOR = Symbol('PLUGIN_JOB_COORDINATOR');

/**
 * Global module bridging old server plugin factory functions into NestJS DI.
 *
 * Each provider wraps a factory from @paperclipai/server and exposes the
 * resulting service instance via a Symbol injection token. Downstream modules
 * (e.g. PluginsModule) inject these tokens to interact with the plugin system.
 */
@Global()
@Module({
  providers: [
    /* ---------- stateless / no-dep factories ---------- */
    {
      provide: PLUGIN_EVENT_BUS,
      useFactory: (): PluginEventBus => createPluginEventBus(),
    },
    {
      provide: PLUGIN_WORKER_MANAGER,
      useFactory: (): PluginWorkerManager => createPluginWorkerManager(),
    },

    /* ---------- db-dependent factories ---------- */
    {
      provide: PLUGIN_JOB_STORE,
      inject: [DATABASE],
      useFactory: (db: Db): PluginJobStore => pluginJobStore(db),
    },
    {
      provide: PLUGIN_LOADER,
      inject: [DATABASE],
      useFactory: (db: Db): PluginLoader => pluginLoader(db),
    },
    {
      provide: PLUGIN_LIFECYCLE_MANAGER,
      inject: [DATABASE, PLUGIN_WORKER_MANAGER],
      useFactory: (db: Db, workerManager: PluginWorkerManager): PluginLifecycleManager =>
        pluginLifecycleManager(db, { workerManager }),
    },

    /* ---------- composite factories (multiple deps) ---------- */
    {
      provide: PLUGIN_JOB_SCHEDULER,
      inject: [DATABASE, PLUGIN_JOB_STORE, PLUGIN_WORKER_MANAGER],
      useFactory: (db: Db, jobStore: PluginJobStore, workerManager: PluginWorkerManager): PluginJobScheduler =>
        createPluginJobScheduler({ db, jobStore, workerManager }),
    },
    {
      provide: PLUGIN_TOOL_DISPATCHER,
      inject: [DATABASE, PLUGIN_WORKER_MANAGER, PLUGIN_LIFECYCLE_MANAGER],
      useFactory: (db: Db, workerManager: PluginWorkerManager, lifecycleManager: PluginLifecycleManager): PluginToolDispatcher =>
        createPluginToolDispatcher({ db, workerManager, lifecycleManager }),
    },
    {
      provide: PLUGIN_JOB_COORDINATOR,
      inject: [DATABASE, PLUGIN_LIFECYCLE_MANAGER, PLUGIN_JOB_SCHEDULER, PLUGIN_JOB_STORE],
      useFactory: (db: Db, lifecycle: PluginLifecycleManager, scheduler: PluginJobScheduler, jobStore: PluginJobStore): PluginJobCoordinator =>
        createPluginJobCoordinator({ db, lifecycle, scheduler, jobStore }),
    },
  ],
  exports: [
    PLUGIN_LOADER,
    PLUGIN_LIFECYCLE_MANAGER,
    PLUGIN_WORKER_MANAGER,
    PLUGIN_JOB_SCHEDULER,
    PLUGIN_JOB_STORE,
    PLUGIN_TOOL_DISPATCHER,
    PLUGIN_EVENT_BUS,
    PLUGIN_JOB_COORDINATOR,
  ],
})
export class PluginBridgeModule {}
