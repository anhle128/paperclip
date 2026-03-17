import { Inject, Injectable } from '@nestjs/common';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Db } from '@paperclipai/db';
import { pluginLogs, pluginWebhookDeliveries } from '@paperclipai/db';
import { and, desc, eq, gte } from 'drizzle-orm';
import type { PluginStatus } from '@paperclipai/shared';
import { PLUGIN_STATUSES } from '@paperclipai/shared';
import {
  getPluginUiContributionMetadata,
  validateInstanceConfig,
} from '@paperclipai/server/services/plugins';
import type {
  PluginLoader,
  PluginLifecycleManager,
  PluginWorkerManager,
  PluginJobScheduler,
  PluginJobStore,
  PluginToolDispatcher,
  PluginStreamBus,
} from '@paperclipai/server/services/plugins';
import {
  PLUGIN_LOADER,
  PLUGIN_LIFECYCLE_MANAGER,
  PLUGIN_WORKER_MANAGER,
  PLUGIN_JOB_SCHEDULER,
  PLUGIN_JOB_STORE,
  PLUGIN_TOOL_DISPATCHER,
  PLUGIN_REGISTRY,
  PLUGIN_STREAM_BUS,
  type PluginRegistry,
} from '../../infrastructure/plugin-bridge/index.js';
import { DATABASE } from '../../infrastructure/database/index.js';

/** UUID v4 regex for plugin ID route resolution. */
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../../../..');

interface AvailablePluginExample {
  packageName: string;
  pluginKey: string;
  displayName: string;
  description: string;
  localPath: string;
  tag: 'example';
}

const BUNDLED_PLUGIN_EXAMPLES: AvailablePluginExample[] = [
  {
    packageName: '@paperclipai/plugin-hello-world-example',
    pluginKey: 'paperclip.hello-world-example',
    displayName: 'Hello World Widget (Example)',
    description: 'Reference UI plugin that adds a simple Hello World widget to the Paperclip dashboard.',
    localPath: 'packages/plugins/examples/plugin-hello-world-example',
    tag: 'example',
  },
  {
    packageName: '@paperclipai/plugin-file-browser-example',
    pluginKey: 'paperclip-file-browser-example',
    displayName: 'File Browser (Example)',
    description: 'Example plugin that adds a Files link in project navigation plus a project detail file browser.',
    localPath: 'packages/plugins/examples/plugin-file-browser-example',
    tag: 'example',
  },
  {
    packageName: '@paperclipai/plugin-kitchen-sink-example',
    pluginKey: 'paperclip-kitchen-sink-example',
    displayName: 'Kitchen Sink (Example)',
    description: 'Reference plugin that demonstrates the current Paperclip plugin API surface.',
    localPath: 'packages/plugins/examples/plugin-kitchen-sink-example',
    tag: 'example',
  },
];

/**
 * Resolve a plugin by database UUID or plugin key.
 */
async function resolvePlugin(
  registry: PluginRegistry,
  pluginId: string,
) {
  const isUuid = UUID_REGEX.test(pluginId);
  const isScopedPackageKey = pluginId.startsWith('@') || pluginId.includes('/');

  if (isScopedPackageKey && !isUuid) {
    return registry.getByKey(pluginId);
  }

  try {
    const byId = await registry.getById(pluginId);
    if (byId) return byId;
  } catch (error) {
    const maybeCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? (error as { code?: unknown }).code
        : undefined;
    if (maybeCode !== '22P02') throw error;
  }

  return registry.getByKey(pluginId);
}

@Injectable()
export class PluginsService {
  constructor(
    @Inject(DATABASE) public readonly db: Db,
    @Inject(PLUGIN_REGISTRY) public readonly registry: PluginRegistry,
    @Inject(PLUGIN_LOADER) public readonly loader: PluginLoader,
    @Inject(PLUGIN_LIFECYCLE_MANAGER) public readonly lifecycle: PluginLifecycleManager,
    @Inject(PLUGIN_WORKER_MANAGER) public readonly workerManager: PluginWorkerManager,
    @Inject(PLUGIN_JOB_SCHEDULER) public readonly scheduler: PluginJobScheduler,
    @Inject(PLUGIN_JOB_STORE) public readonly jobStore: PluginJobStore,
    @Inject(PLUGIN_TOOL_DISPATCHER) public readonly toolDispatcher: PluginToolDispatcher,
    @Inject(PLUGIN_STREAM_BUS) public readonly streamBus: PluginStreamBus,
  ) {}

  /** Resolve plugin by ID or key. */
  resolvePlugin(pluginId: string) {
    return resolvePlugin(this.registry, pluginId);
  }

  /** List plugins, optionally filtered by status. */
  async listPlugins(status?: string) {
    if (status !== undefined) {
      if (typeof status !== 'string' || !(PLUGIN_STATUSES as readonly string[]).includes(status)) {
        return { error: `Invalid status '${String(status)}'. Must be one of: ${PLUGIN_STATUSES.join(', ')}` };
      }
      return this.registry.listByStatus(status as PluginStatus);
    }
    return this.registry.listInstalled();
  }

  /** List bundled example plugins available on disk. */
  listExamples(): AvailablePluginExample[] {
    return BUNDLED_PLUGIN_EXAMPLES.flatMap((plugin) => {
      const absoluteLocalPath = path.resolve(REPO_ROOT, plugin.localPath);
      if (!existsSync(absoluteLocalPath)) return [];
      return [{ ...plugin, localPath: absoluteLocalPath }];
    });
  }

  /** Get UI contributions from all ready plugins. */
  async getUiContributions() {
    const plugins = await this.registry.listByStatus('ready');
    return plugins
      .map((plugin) => {
        const manifest = plugin.manifestJson;
        if (!manifest) return null;
        const uiMetadata = getPluginUiContributionMetadata(manifest);
        if (!uiMetadata) return null;
        return {
          pluginId: plugin.id,
          pluginKey: plugin.pluginKey,
          displayName: manifest.displayName,
          version: plugin.version,
          updatedAt: plugin.updatedAt.toISOString(),
          uiEntryFile: uiMetadata.uiEntryFile,
          slots: uiMetadata.slots,
          launchers: uiMetadata.launchers,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }

  /** Query plugin logs. */
  async getPluginLogs(pluginId: string, limit: number, level?: string, since?: string) {
    const conditions = [eq(pluginLogs.pluginId, pluginId)];
    if (level) conditions.push(eq(pluginLogs.level, level));
    if (since) {
      const sinceDate = new Date(since);
      if (!isNaN(sinceDate.getTime())) {
        conditions.push(gte(pluginLogs.createdAt, sinceDate));
      }
    }
    return this.db
      .select()
      .from(pluginLogs)
      .where(and(...conditions))
      .orderBy(desc(pluginLogs.createdAt))
      .limit(limit);
  }

  /** Validate instance config against manifest schema. */
  validateConfig(configJson: Record<string, unknown>, schema: Record<string, unknown>): { valid: boolean; errors?: Array<{ field: string; message: string }> } {
    return validateInstanceConfig(configJson, schema);
  }

  /** Get recent webhook deliveries for a plugin. */
  async getRecentWebhookDeliveries(pluginId: string, limit = 10) {
    return this.db
      .select({
        id: pluginWebhookDeliveries.id,
        webhookKey: pluginWebhookDeliveries.webhookKey,
        status: pluginWebhookDeliveries.status,
        durationMs: pluginWebhookDeliveries.durationMs,
        error: pluginWebhookDeliveries.error,
        startedAt: pluginWebhookDeliveries.startedAt,
        finishedAt: pluginWebhookDeliveries.finishedAt,
        createdAt: pluginWebhookDeliveries.createdAt,
      })
      .from(pluginWebhookDeliveries)
      .where(eq(pluginWebhookDeliveries.pluginId, pluginId))
      .orderBy(desc(pluginWebhookDeliveries.createdAt))
      .limit(limit);
  }
}
