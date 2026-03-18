import {
  Controller, Get, Inject, Post, Delete, Param, Query, Body,
  UseGuards, HttpException, HttpStatus,
} from '@nestjs/common';
import { BoardMutationGuard } from '../../common/guards/board-mutation.guard.js';
import { PluginsService } from './plugins.service.js';

/**
 * Plugin CRUD controller — list, get, install, uninstall, enable, disable,
 * health, upgrade, logs, config, examples, ui-contributions, dashboard.
 *
 * All routes require board actor (via BoardMutationGuard or global ActorGuard).
 * Mounted under /api/plugins via module prefix.
 */
@Controller('api/plugins')
@UseGuards(BoardMutationGuard)
export class PluginsCrudController {
  constructor(@Inject(PluginsService) private readonly pluginsService: PluginsService) {}

  /** GET /api/plugins — list all plugins, optional ?status= filter. */
  @Get()
  async list(@Query('status') status?: string) {
    const result = await this.pluginsService.listPlugins(status);
    if (result && typeof result === 'object' && 'error' in result) {
      throw new HttpException(result, HttpStatus.BAD_REQUEST);
    }
    return result;
  }

  /** GET /api/plugins/examples — bundled example plugins. */
  @Get('examples')
  listExamples(): unknown {
    return this.pluginsService.listExamples();
  }

  /** GET /api/plugins/ui-contributions — UI slots from ready plugins. */
  @Get('ui-contributions')
  getUiContributions() {
    return this.pluginsService.getUiContributions();
  }

  /** GET /api/plugins/:pluginId — get single plugin by ID or key. */
  @Get(':pluginId')
  async get(@Param('pluginId') pluginId: string) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);

    const worker = this.pluginsService.workerManager.getWorker(plugin.id);
    const supportsConfigTest = worker
      ? worker.supportedMethods.includes('validateConfig')
      : false;

    return { ...plugin, supportsConfigTest };
  }

  /** POST /api/plugins/install — install from npm or local path. */
  @Post('install')
  async install(@Body() body: { packageName?: string; version?: string; isLocalPath?: boolean }) {
    if (!body?.packageName || typeof body.packageName !== 'string') {
      throw new HttpException({ error: 'packageName is required and must be a string' }, HttpStatus.BAD_REQUEST);
    }

    const trimmedPackage = body.packageName.trim();
    if (trimmedPackage.length === 0) {
      throw new HttpException({ error: 'packageName cannot be empty' }, HttpStatus.BAD_REQUEST);
    }
    if (!body.isLocalPath && /[<>:"|?*]/.test(trimmedPackage)) {
      throw new HttpException({ error: 'packageName contains invalid characters' }, HttpStatus.BAD_REQUEST);
    }

    try {
      const installOptions = body.isLocalPath
        ? { localPath: trimmedPackage }
        : { packageName: trimmedPackage, version: body.version?.trim() };

      const discovered = await this.pluginsService.loader.installPlugin(installOptions);
      if (!discovered.manifest) {
        throw new HttpException({ error: 'Plugin installed but manifest is missing' }, HttpStatus.INTERNAL_SERVER_ERROR);
      }

      const existingPlugin = await this.pluginsService.registry.getByKey(discovered.manifest.id);
      if (existingPlugin) {
        await this.pluginsService.lifecycle.load(existingPlugin.id);
        return await this.pluginsService.registry.getById(existingPlugin.id);
      }
      throw new HttpException({ error: 'Plugin installed but not found in registry' }, HttpStatus.INTERNAL_SERVER_ERROR);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw new HttpException({ error: err instanceof Error ? err.message : String(err) }, HttpStatus.BAD_REQUEST);
    }
  }

  /** DELETE /api/plugins/:pluginId — uninstall (optional ?purge=true). */
  @Delete(':pluginId')
  async uninstall(@Param('pluginId') pluginId: string, @Query('purge') purge?: string) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);

    try {
      return await this.pluginsService.lifecycle.unload(plugin.id, purge === 'true');
    } catch (err) {
      throw new HttpException({ error: err instanceof Error ? err.message : String(err) }, HttpStatus.BAD_REQUEST);
    }
  }

  /** POST /api/plugins/:pluginId/enable — enable a plugin. */
  @Post(':pluginId/enable')
  async enable(@Param('pluginId') pluginId: string) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);

    try {
      return await this.pluginsService.lifecycle.enable(plugin.id);
    } catch (err) {
      throw new HttpException({ error: err instanceof Error ? err.message : String(err) }, HttpStatus.BAD_REQUEST);
    }
  }

  /** POST /api/plugins/:pluginId/disable — disable a plugin. */
  @Post(':pluginId/disable')
  async disable(@Param('pluginId') pluginId: string, @Body() body?: { reason?: string }) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);

    try {
      return await this.pluginsService.lifecycle.disable(plugin.id, body?.reason);
    } catch (err) {
      throw new HttpException({ error: err instanceof Error ? err.message : String(err) }, HttpStatus.BAD_REQUEST);
    }
  }

  /** GET /api/plugins/:pluginId/health — run health diagnostics. */
  @Get(':pluginId/health')
  async health(@Param('pluginId') pluginId: string) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);

    const checks: Array<{ name: string; passed: boolean; message?: string }> = [];
    checks.push({ name: 'registry', passed: true, message: 'Plugin found in registry' });

    const hasValidManifest = Boolean(plugin.manifestJson?.id);
    checks.push({ name: 'manifest', passed: hasValidManifest, message: hasValidManifest ? 'Manifest is valid' : 'Manifest is invalid or missing' });

    const isHealthy = plugin.status === 'ready';
    checks.push({ name: 'status', passed: isHealthy, message: `Current status: ${plugin.status}` });

    const hasNoError = !plugin.lastError;
    if (!hasNoError) {
      checks.push({ name: 'error_state', passed: false, message: plugin.lastError ?? undefined });
    }

    return {
      pluginId: plugin.id,
      status: plugin.status,
      healthy: isHealthy && hasValidManifest && hasNoError,
      checks,
      lastError: plugin.lastError ?? undefined,
    };
  }

  /** GET /api/plugins/:pluginId/logs — query recent log entries. */
  @Get(':pluginId/logs')
  async logs(
    @Param('pluginId') pluginId: string,
    @Query('limit') limitStr?: string,
    @Query('level') level?: string,
    @Query('since') since?: string,
  ) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);

    const limit = Math.min(Math.max(parseInt(limitStr ?? '25', 10) || 25, 1), 500);
    return this.pluginsService.getPluginLogs(plugin.id, limit, level, since);
  }

  /** POST /api/plugins/:pluginId/upgrade — upgrade to newer version. */
  @Post(':pluginId/upgrade')
  async upgrade(@Param('pluginId') pluginId: string, @Body() body?: { version?: string }) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);

    try {
      return await this.pluginsService.lifecycle.upgrade(plugin.id, body?.version);
    } catch (err) {
      throw new HttpException({ error: err instanceof Error ? err.message : String(err) }, HttpStatus.BAD_REQUEST);
    }
  }
}
