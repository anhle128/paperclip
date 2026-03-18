import {
  Controller, Get, Inject, Post, Param, Body, Req,
  UseGuards, HttpException, HttpStatus,
} from '@nestjs/common';
import type { Request } from 'express';
import { BoardMutationGuard } from '../../common/guards/board-mutation.guard.js';
import { REQUEST_ACTOR_KEY, type Actor } from '../../common/types/index.js';
import { PluginsService } from './plugins.service.js';

/**
 * Plugin config controller — get, save, and test plugin instance configuration.
 */
@Controller('api/plugins')
@UseGuards(BoardMutationGuard)
export class PluginsConfigController {
  constructor(@Inject(PluginsService) private readonly pluginsService: PluginsService) {}

  /** GET /api/plugins/:pluginId/config — get current plugin config. */
  @Get(':pluginId/config')
  async getConfig(@Param('pluginId') pluginId: string) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);
    return this.pluginsService.registry.getConfig(plugin.id);
  }

  /** POST /api/plugins/:pluginId/config — save (upsert) plugin config. */
  @Post(':pluginId/config')
  async saveConfig(
    @Param('pluginId') pluginId: string,
    @Body() body: { configJson?: Record<string, unknown> },
    @Req() req: Request,
  ) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);

    if (!body?.configJson || typeof body.configJson !== 'object') {
      throw new HttpException({ error: '"configJson" is required and must be an object' }, HttpStatus.BAD_REQUEST);
    }

    // Strip devUiUrl unless instance admin
    const actor: Actor | undefined = (req as unknown as Record<string, unknown>)[REQUEST_ACTOR_KEY] as Actor | undefined;
    if (
      'devUiUrl' in body.configJson &&
      !(actor?.type === 'board' && actor.isInstanceAdmin)
    ) {
      delete body.configJson.devUiUrl;
    }

    // Validate against instanceConfigSchema
    const schema = plugin.manifestJson?.instanceConfigSchema;
    if (schema && Object.keys(schema).length > 0) {
      const validation = this.pluginsService.validateConfig(body.configJson, schema);
      if (!validation.valid) {
        throw new HttpException({
          error: "Configuration does not match the plugin's instanceConfigSchema",
          fieldErrors: validation.errors,
        }, HttpStatus.BAD_REQUEST);
      }
    }

    try {
      const result = await this.pluginsService.registry.upsertConfig(plugin.id, {
        configJson: body.configJson,
      });

      // Notify running worker about config change
      if (this.pluginsService.workerManager.isRunning(plugin.id)) {
        try {
          await this.pluginsService.workerManager.call(
            plugin.id,
            'configChanged',
            { config: body.configJson },
          );
        } catch {
          // If worker doesn't handle live config, restart it
          try {
            await this.pluginsService.lifecycle.restartWorker(plugin.id);
          } catch {
            // Restart failure is non-fatal
          }
        }
      }

      return result;
    } catch (err) {
      throw new HttpException({ error: err instanceof Error ? err.message : String(err) }, HttpStatus.BAD_REQUEST);
    }
  }

  /** POST /api/plugins/:pluginId/config/test — test config via worker RPC. */
  @Post(':pluginId/config/test')
  async testConfig(
    @Param('pluginId') pluginId: string,
    @Body() body: { configJson?: Record<string, unknown> },
  ) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);

    if (plugin.status !== 'ready') {
      throw new HttpException({ error: `Plugin is not ready (current status: ${plugin.status})` }, HttpStatus.BAD_REQUEST);
    }

    if (!body?.configJson || typeof body.configJson !== 'object') {
      throw new HttpException({ error: '"configJson" is required and must be an object' }, HttpStatus.BAD_REQUEST);
    }

    // Fast schema-level rejection before hitting worker RPC
    const schema = plugin.manifestJson?.instanceConfigSchema;
    if (schema && Object.keys(schema).length > 0) {
      const validation = this.pluginsService.validateConfig(body.configJson, schema);
      if (!validation.valid) {
        throw new HttpException({
          error: "Configuration does not match the plugin's instanceConfigSchema",
          fieldErrors: validation.errors,
        }, HttpStatus.BAD_REQUEST);
      }
    }

    try {
      const result = await this.pluginsService.workerManager.call(
        plugin.id,
        'validateConfig',
        { config: body.configJson },
      ) as { ok: boolean; warnings?: string[]; errors?: string[] };

      if (result.ok) {
        const warningText = result.warnings?.length
          ? `Warnings: ${result.warnings.join('; ')}`
          : undefined;
        return { valid: true, message: warningText };
      }
      const errorText = result.errors?.length
        ? result.errors.join('; ')
        : 'Configuration validation failed.';
      return { valid: false, message: errorText };
    } catch (err) {
      // Worker doesn't implement validateConfig
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes('not_implemented') || message.includes('METHOD_NOT_IMPLEMENTED')) {
        return { valid: false, supported: false, message: 'This plugin does not support configuration testing.' };
      }
      throw new HttpException({
        code: 'UNKNOWN',
        message,
      }, HttpStatus.BAD_GATEWAY);
    }
  }
}
