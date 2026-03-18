import {
  Controller, Get, Inject, Post, Param, Query, Body, Res, Req,
  UseGuards, HttpException, HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { BoardMutationGuard } from '../../common/guards/board-mutation.guard.js';
import { REQUEST_ACTOR_KEY, type Actor } from '../../common/types/index.js';
import { PluginsService } from './plugins.service.js';

/** Map RPC error to bridge-level error response. */
function mapRpcErrorToBridgeError(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('not running') || message.includes('not registered')) {
    return { code: 'WORKER_UNAVAILABLE', message };
  }
  return { code: 'UNKNOWN', message };
}

/** Assert actor has access to the given company. */
function assertCompanyAccess(req: Request, companyId: string) {
  const actor = (req as unknown as Record<string, unknown>)[REQUEST_ACTOR_KEY] as Actor | undefined;
  if (!actor) throw new HttpException({ error: 'Unauthorized' }, HttpStatus.FORBIDDEN);
  if (actor.source === 'local_implicit') return;
  if (actor.type === 'board' && actor.isInstanceAdmin) return;
  if (actor.type === 'board' && actor.companyIds?.includes(companyId)) return;
  if (actor.type === 'agent' && actor.companyId === companyId) return;
  throw new HttpException({ error: 'Company access denied' }, HttpStatus.FORBIDDEN);
}

/**
 * Plugin bridge controller — getData/performAction proxy, tool discovery/execution, SSE streams.
 */
@Controller('api/plugins')
@UseGuards(BoardMutationGuard)
export class PluginsBridgeController {
  constructor(@Inject(PluginsService) private readonly pluginsService: PluginsService) {}

  /** GET /api/plugins/tools — list all available plugin tools. */
  @Get('tools')
  listTools(@Query('pluginId') pluginId?: string): unknown {
    const filter = pluginId ? { pluginId } : undefined;
    return this.pluginsService.toolDispatcher.listToolsForAgent(filter);
  }

  /** POST /api/plugins/tools/execute — execute a plugin tool. */
  @Post('tools/execute')
  async executeTool(
    @Body() body: { tool?: string; parameters?: unknown; runContext?: Record<string, unknown> },
    @Req() req: Request,
  ): Promise<unknown> {
    if (!body?.tool || typeof body.tool !== 'string') {
      throw new HttpException({ error: '"tool" is required and must be a string' }, HttpStatus.BAD_REQUEST);
    }
    if (!body.runContext || typeof body.runContext !== 'object') {
      throw new HttpException({ error: '"runContext" is required and must be an object' }, HttpStatus.BAD_REQUEST);
    }

    const { agentId, runId, companyId, projectId } = body.runContext as Record<string, string>;
    if (!agentId || !runId || !companyId || !projectId) {
      throw new HttpException({ error: '"runContext" must include agentId, runId, companyId, and projectId' }, HttpStatus.BAD_REQUEST);
    }

    assertCompanyAccess(req, companyId);

    const registeredTool = this.pluginsService.toolDispatcher.getTool(body.tool);
    if (!registeredTool) {
      throw new HttpException({ error: `Tool "${body.tool}" not found` }, HttpStatus.NOT_FOUND);
    }

    try {
      return await this.pluginsService.toolDispatcher.executeTool(
        body.tool,
        body.parameters ?? {},
        body.runContext as never,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const status = (message.includes('not running') || message.includes('worker'))
        ? HttpStatus.BAD_GATEWAY
        : HttpStatus.INTERNAL_SERVER_ERROR;
      throw new HttpException({ error: message }, status);
    }
  }

  /** POST /api/plugins/:pluginId/bridge/data — proxy getData to plugin worker. */
  @Post(':pluginId/bridge/data')
  async bridgeData(
    @Param('pluginId') pluginId: string,
    @Body() body: { key?: string; companyId?: string; params?: Record<string, unknown>; renderEnvironment?: unknown },
    @Req() req: Request,
  ) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);
    if (plugin.status !== 'ready') {
      throw new HttpException({ code: 'WORKER_UNAVAILABLE', message: `Plugin is not ready (current status: ${plugin.status})` }, HttpStatus.BAD_GATEWAY);
    }
    if (!body?.key || typeof body.key !== 'string') {
      throw new HttpException({ error: '"key" is required and must be a string' }, HttpStatus.BAD_REQUEST);
    }
    if (body.companyId) assertCompanyAccess(req, body.companyId);

    try {
      const result = await this.pluginsService.workerManager.call(plugin.id, 'getData', {
        key: body.key,
        params: body.params ?? {},
        renderEnvironment: (body.renderEnvironment ?? null) as never,
      });
      return { data: result };
    } catch (err) {
      throw new HttpException(mapRpcErrorToBridgeError(err), HttpStatus.BAD_GATEWAY);
    }
  }

  /** POST /api/plugins/:pluginId/bridge/action — proxy performAction to plugin worker. */
  @Post(':pluginId/bridge/action')
  async bridgeAction(
    @Param('pluginId') pluginId: string,
    @Body() body: { key?: string; companyId?: string; params?: Record<string, unknown>; renderEnvironment?: unknown },
    @Req() req: Request,
  ) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);
    if (plugin.status !== 'ready') {
      throw new HttpException({ code: 'WORKER_UNAVAILABLE', message: `Plugin is not ready (current status: ${plugin.status})` }, HttpStatus.BAD_GATEWAY);
    }
    if (!body?.key || typeof body.key !== 'string') {
      throw new HttpException({ error: '"key" is required and must be a string' }, HttpStatus.BAD_REQUEST);
    }
    if (body.companyId) assertCompanyAccess(req, body.companyId);

    try {
      const result = await this.pluginsService.workerManager.call(plugin.id, 'performAction', {
        key: body.key,
        params: body.params ?? {},
        renderEnvironment: (body.renderEnvironment ?? null) as never,
      });
      return { data: result };
    } catch (err) {
      throw new HttpException(mapRpcErrorToBridgeError(err), HttpStatus.BAD_GATEWAY);
    }
  }

  /** POST /api/plugins/:pluginId/data/:key — URL-keyed getData proxy. */
  @Post(':pluginId/data/:key')
  async bridgeDataByKey(
    @Param('pluginId') pluginId: string,
    @Param('key') key: string,
    @Body() body: { companyId?: string; params?: Record<string, unknown>; renderEnvironment?: unknown },
    @Req() req: Request,
  ) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);
    if (plugin.status !== 'ready') {
      throw new HttpException({ code: 'WORKER_UNAVAILABLE', message: `Plugin is not ready (current status: ${plugin.status})` }, HttpStatus.BAD_GATEWAY);
    }
    if (body?.companyId) assertCompanyAccess(req, body.companyId);

    try {
      const result = await this.pluginsService.workerManager.call(plugin.id, 'getData', {
        key,
        params: body?.params ?? {},
        renderEnvironment: (body?.renderEnvironment ?? null) as never,
      });
      return { data: result };
    } catch (err) {
      throw new HttpException(mapRpcErrorToBridgeError(err), HttpStatus.BAD_GATEWAY);
    }
  }

  /** POST /api/plugins/:pluginId/actions/:key — URL-keyed performAction proxy. */
  @Post(':pluginId/actions/:key')
  async bridgeActionByKey(
    @Param('pluginId') pluginId: string,
    @Param('key') key: string,
    @Body() body: { companyId?: string; params?: Record<string, unknown>; renderEnvironment?: unknown },
    @Req() req: Request,
  ) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);
    if (plugin.status !== 'ready') {
      throw new HttpException({ code: 'WORKER_UNAVAILABLE', message: `Plugin is not ready (current status: ${plugin.status})` }, HttpStatus.BAD_GATEWAY);
    }
    if (body?.companyId) assertCompanyAccess(req, body.companyId);

    try {
      const result = await this.pluginsService.workerManager.call(plugin.id, 'performAction', {
        key,
        params: body?.params ?? {},
        renderEnvironment: (body?.renderEnvironment ?? null) as never,
      });
      return { data: result };
    } catch (err) {
      throw new HttpException(mapRpcErrorToBridgeError(err), HttpStatus.BAD_GATEWAY);
    }
  }

  /** GET /api/plugins/:pluginId/bridge/stream/:channel — SSE stream from worker to UI. */
  @Get(':pluginId/bridge/stream/:channel')
  async bridgeStream(
    @Param('pluginId') pluginId: string,
    @Param('channel') channel: string,
    @Query('companyId') companyId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!companyId) {
      res.status(400).json({ error: '"companyId" query parameter is required' });
      return;
    }

    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) {
      res.status(404).json({ error: 'Plugin not found' });
      return;
    }

    assertCompanyAccess(req, companyId);

    // Set SSE headers
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    res.write(':ok\n\n');

    let unsubscribed = false;
    const safeUnsubscribe = () => {
      if (!unsubscribed) {
        unsubscribed = true;
        unsubscribe();
      }
    };

    const unsubscribe = this.pluginsService.streamBus.subscribe(
      plugin.id,
      channel,
      companyId,
      (event: unknown, eventType: string) => {
        if (unsubscribed || !res.writable) return;
        try {
          if (eventType !== 'message') res.write(`event: ${eventType}\n`);
          res.write(`data: ${JSON.stringify(event)}\n\n`);
        } catch {
          safeUnsubscribe();
        }
      },
    );

    req.on('close', safeUnsubscribe);
    res.on('error', safeUnsubscribe);
  }
}
