import { Controller, Get, Param, Res } from '@nestjs/common';
import type { Response } from 'express';

import { Public } from '../../common/decorators/public.decorator.js';
import { PluginUiStaticService } from './plugin-ui-static.service.js';

/**
 * Serves plugin UI static files from the plugin's dist/ui/ directory.
 *
 * Mounted at `/_plugins/:pluginId/ui/*filePath` (outside the /api prefix).
 * Public route — no auth required (plugin UI bundles are static assets).
 *
 * @see PLUGIN_SPEC.md §19.0.3 — Bundle Serving
 */
@Controller('_plugins')
export class PluginUiStaticController {
  constructor(private readonly pluginUiStaticService: PluginUiStaticService) {}

  /**
   * GET /_plugins/:pluginId/ui/*filePath
   *
   * Serve a static file from a plugin's UI bundle directory.
   * The :pluginId accepts either a database UUID or plugin key.
   */
  @Public()
  @Get(':pluginId/ui/*filePath')
  async servePluginUiFile(
    @Param('pluginId') pluginId: string,
    @Param('filePath') filePathParam: string | string[],
    @Res() res: Response,
  ): Promise<void> {
    // Express 5 named wildcards may return array of path segments or string
    const rawFilePath = Array.isArray(filePathParam)
      ? filePathParam.join('/')
      : filePathParam;

    await this.pluginUiStaticService.serveFile(pluginId, rawFilePath, res);
  }
}
