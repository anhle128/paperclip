/**
 * Barrel exports for plugin system factory functions and types.
 * Used by server-v2 plugin bridge module via sub-export "@paperclipai/server/services/plugins".
 */

export { pluginLoader, type PluginLoader, type PluginLoaderOptions, type PluginRuntimeServices } from "./plugin-loader.js";
export { pluginLifecycleManager, type PluginLifecycleManager, type PluginLifecycleManagerOptions } from "./plugin-lifecycle.js";
export { createPluginWorkerManager, type PluginWorkerManager, type PluginWorkerManagerOptions } from "./plugin-worker-manager.js";
export { createPluginJobScheduler, type PluginJobScheduler, type PluginJobSchedulerOptions } from "./plugin-job-scheduler.js";
export { pluginJobStore, type PluginJobStore } from "./plugin-job-store.js";
export { createPluginToolDispatcher, type PluginToolDispatcher, type PluginToolDispatcherOptions } from "./plugin-tool-dispatcher.js";
export { createPluginEventBus, type PluginEventBus } from "./plugin-event-bus.js";
export { createPluginJobCoordinator, type PluginJobCoordinator, type PluginJobCoordinatorOptions } from "./plugin-job-coordinator.js";
export { pluginRegistryService } from "./plugin-registry.js";
export { getPluginUiContributionMetadata } from "./plugin-loader.js";
export { validateInstanceConfig } from "./plugin-config-validator.js";
export { createPluginStreamBus, type PluginStreamBus } from "./plugin-stream-bus.js";
