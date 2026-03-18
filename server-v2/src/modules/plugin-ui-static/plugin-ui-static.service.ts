import { Inject, Injectable, Logger } from '@nestjs/common';
import path from 'node:path';
import fs from 'node:fs';
import type { Response } from 'express';

import {
  PLUGIN_REGISTRY,
  type PluginRegistry,
} from '../../infrastructure/plugin-bridge/index.js';
import {
  DEFAULT_LOCAL_PLUGIN_DIR,
  MIME_TYPES,
  CACHE_CONTROL_IMMUTABLE,
  CACHE_CONTROL_REVALIDATE,
  isContentHashed,
  computeETag,
  resolvePluginUiDir,
} from './plugin-ui-static.helpers.js';

/** UUID v4 regex for plugin ID route resolution. */
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class PluginUiStaticService {
  private readonly log = new Logger(PluginUiStaticService.name);
  private readonly localPluginDir = DEFAULT_LOCAL_PLUGIN_DIR;

  constructor(
    @Inject(PLUGIN_REGISTRY) private readonly registry: PluginRegistry,
  ) {}

  /**
   * Serve a plugin UI static file.
   * Handles plugin lookup, security checks, cache headers, and file sending.
   */
  async serveFile(pluginId: string, rawFilePath: string, res: Response): Promise<void> {
    if (!rawFilePath || rawFilePath.length === 0) {
      res.status(400).json({ error: 'File path is required' });
      return;
    }

    // Step 1: Look up the plugin by UUID or key
    const plugin = await this.resolvePlugin(pluginId);
    if (!plugin) {
      res.status(404).json({ error: 'Plugin not found' });
      return;
    }

    // Step 2: Verify plugin is ready and has UI declared
    if (plugin.status !== 'ready') {
      res.status(403).json({ error: `Plugin UI is not available (status: ${plugin.status})` });
      return;
    }

    const manifest = plugin.manifestJson;
    if (!manifest?.entrypoints?.ui) {
      res.status(404).json({ error: 'Plugin does not declare a UI bundle' });
      return;
    }

    // Step 2b: Check for devUiUrl — proxy to local dev server
    const proxyHandled = await this.tryDevProxy(plugin.id, rawFilePath, res);
    if (proxyHandled) return;

    // Step 3: Resolve the plugin's UI directory
    const uiDir = resolvePluginUiDir(
      this.localPluginDir,
      plugin.packageName,
      manifest.entrypoints.ui,
      plugin.packagePath,
    );

    if (!uiDir) {
      this.log.warn(`UI directory not found on disk for plugin ${plugin.id}`);
      res.status(404).json({ error: 'Plugin UI directory not found' });
      return;
    }

    // Step 4: Resolve file path and prevent traversal (including symlinks)
    const resolvedFilePath = path.resolve(uiDir, rawFilePath);

    let fileStat: fs.Stats;
    try {
      fileStat = fs.statSync(resolvedFilePath);
    } catch {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    // Security: resolve symlinks and verify containment
    let realFilePath: string;
    let realUiDir: string;
    try {
      realFilePath = fs.realpathSync(resolvedFilePath);
      realUiDir = fs.realpathSync(uiDir);
    } catch {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    const relative = path.relative(realUiDir, realFilePath);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    if (!fileStat.isFile()) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    // Step 5: Set cache headers
    this.setCacheHeaders(resolvedFilePath, fileStat, res);

    // Step 6: Set Content-Type
    const ext = path.extname(resolvedFilePath).toLowerCase();
    const contentType = MIME_TYPES[ext];
    if (contentType) res.set('Content-Type', contentType);

    // Step 7: CORS header (plugin UI may load from different origin in dev)
    res.set('Access-Control-Allow-Origin', '*');

    // Step 8: Send file (allow dotfiles for worktree paths)
    res.sendFile(resolvedFilePath, { dotfiles: 'allow' }, (err) => {
      if (err) {
        this.log.error(`Error sending file ${resolvedFilePath} for plugin ${plugin.id}: ${err}`);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Failed to serve file' });
        }
      }
    });
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private async resolvePlugin(pluginId: string) {
    let plugin = null;
    try {
      if (UUID_REGEX.test(pluginId)) {
        plugin = await this.registry.getById(pluginId);
      }
    } catch (error) {
      const maybeCode =
        typeof error === 'object' && error !== null && 'code' in error
          ? (error as { code?: unknown }).code
          : undefined;
      if (maybeCode !== '22P02') throw error;
    }
    if (!plugin) {
      plugin = await this.registry.getByKey(pluginId);
    }
    return plugin;
  }

  private setCacheHeaders(filePath: string, stat: fs.Stats, res: Response): void {
    const basename = path.basename(filePath);
    if (isContentHashed(basename)) {
      res.set('Cache-Control', CACHE_CONTROL_IMMUTABLE);
    } else {
      res.set('Cache-Control', CACHE_CONTROL_REVALIDATE);
      const etag = computeETag(stat.size, stat.mtimeMs);
      res.set('ETag', etag);
      // 304 Not Modified support handled by Express/NestJS automatically
    }
  }

  /**
   * Try proxying to a plugin's devUiUrl. Returns true if proxy handled the response.
   */
  private async tryDevProxy(pluginId: string, rawFilePath: string, res: Response): Promise<boolean> {
    try {
      const configRow = await this.registry.getConfig(pluginId);
      const devUiUrl =
        configRow &&
        typeof configRow === 'object' &&
        'configJson' in configRow &&
        (configRow as { configJson: Record<string, unknown> }).configJson?.devUiUrl;

      if (typeof devUiUrl !== 'string' || devUiUrl.length === 0) return false;

      if (process.env.NODE_ENV === 'production') {
        this.log.warn(`devUiUrl ignored in production for plugin ${pluginId}`);
        return false;
      }

      // Guard against path overriding base URL
      let decodedPath: string;
      try {
        decodedPath = decodeURIComponent(rawFilePath);
      } catch {
        res.status(400).json({ error: 'Invalid file path' });
        return true;
      }
      if (decodedPath.includes('://') || decodedPath.startsWith('//') || decodedPath.startsWith('\\\\')) {
        res.status(400).json({ error: 'Invalid file path' });
        return true;
      }

      const targetUrl = new URL(rawFilePath, devUiUrl.endsWith('/') ? devUiUrl : devUiUrl + '/');

      // SSRF protection
      if (targetUrl.protocol !== 'http:' && targetUrl.protocol !== 'https:') {
        res.status(400).json({ error: 'devUiUrl must use http or https protocol' });
        return true;
      }

      const devHost = targetUrl.hostname;
      const isLoopback = devHost === 'localhost' || devHost === '127.0.0.1' || devHost === '::1' || devHost === '[::1]';
      if (!isLoopback) {
        this.log.warn(`devUiUrl must target localhost for plugin ${pluginId}, rejecting proxy`);
        res.status(400).json({ error: 'devUiUrl must target localhost' });
        return true;
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10_000);
      try {
        const upstream = await fetch(targetUrl.href, { signal: controller.signal });
        if (!upstream.ok) {
          res.status(upstream.status).json({ error: `Dev server returned ${upstream.status}` });
          return true;
        }
        const ct = upstream.headers.get('content-type');
        if (ct) res.set('Content-Type', ct);
        res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
        const body = await upstream.arrayBuffer();
        res.send(Buffer.from(body));
        return true;
      } finally {
        clearTimeout(timeout);
      }
    } catch (proxyErr) {
      this.log.warn(`Failed to proxy to devUiUrl for plugin ${pluginId}: ${proxyErr instanceof Error ? proxyErr.message : String(proxyErr)}`);
      return false; // Fall through to static serving
    }
  }
}
