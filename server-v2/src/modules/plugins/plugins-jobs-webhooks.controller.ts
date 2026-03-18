import {
  Controller, Get, Inject, Post, Param, Query, Req, Res,
  UseGuards, HttpException, HttpStatus,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { pluginWebhookDeliveries } from '@paperclipai/db';
import { BoardMutationGuard } from '../../common/guards/board-mutation.guard.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { PluginsService } from './plugins.service.js';

/**
 * Plugin jobs, webhooks, and dashboard controller.
 */
@Controller('api/plugins')
@UseGuards(BoardMutationGuard)
export class PluginsJobsWebhooksController {
  constructor(@Inject(PluginsService) private readonly pluginsService: PluginsService) {}

  /** GET /api/plugins/:pluginId/jobs — list scheduled jobs for a plugin. */
  @Get(':pluginId/jobs')
  async listJobs(
    @Param('pluginId') pluginId: string,
    @Query('status') status?: string,
  ) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);

    const validStatuses = ['active', 'paused', 'failed'];
    if (status !== undefined && !validStatuses.includes(status)) {
      throw new HttpException({
        error: `Invalid status '${status}'. Must be one of: ${validStatuses.join(', ')}`,
      }, HttpStatus.BAD_REQUEST);
    }

    try {
      return await this.pluginsService.jobStore.listJobs(
        plugin.id,
        status as 'active' | 'paused' | 'failed' | undefined,
      );
    } catch (err) {
      throw new HttpException({ error: err instanceof Error ? err.message : String(err) }, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /** GET /api/plugins/:pluginId/jobs/:jobId/runs — list execution history for a job. */
  @Get(':pluginId/jobs/:jobId/runs')
  async listJobRuns(
    @Param('pluginId') pluginId: string,
    @Param('jobId') jobId: string,
    @Query('limit') limitStr?: string,
  ) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);

    const job = await this.pluginsService.jobStore.getJobByIdForPlugin(plugin.id, jobId);
    if (!job) throw new HttpException({ error: 'Job not found' }, HttpStatus.NOT_FOUND);

    const limit = parseInt(limitStr ?? '25', 10);
    if (isNaN(limit) || limit < 1 || limit > 500) {
      throw new HttpException({ error: 'limit must be a number between 1 and 500' }, HttpStatus.BAD_REQUEST);
    }

    try {
      return await this.pluginsService.jobStore.listRunsByJob(jobId, limit);
    } catch (err) {
      throw new HttpException({ error: err instanceof Error ? err.message : String(err) }, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /** POST /api/plugins/:pluginId/jobs/:jobId/trigger — manually trigger a job. */
  @Post(':pluginId/jobs/:jobId/trigger')
  async triggerJob(
    @Param('pluginId') pluginId: string,
    @Param('jobId') jobId: string,
  ): Promise<unknown> {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);

    const job = await this.pluginsService.jobStore.getJobByIdForPlugin(plugin.id, jobId);
    if (!job) throw new HttpException({ error: 'Job not found' }, HttpStatus.NOT_FOUND);

    try {
      return await this.pluginsService.scheduler.triggerJob(jobId, 'manual');
    } catch (err) {
      throw new HttpException({ error: err instanceof Error ? err.message : String(err) }, HttpStatus.BAD_REQUEST);
    }
  }

  /**
   * POST /api/plugins/:pluginId/webhooks/:endpointKey — receive inbound webhook.
   * Note: Public endpoint (no board auth required) — external callers need access.
   */
  @Public()
  @Post(':pluginId/webhooks/:endpointKey')
  async receiveWebhook(
    @Param('pluginId') pluginId: string,
    @Param('endpointKey') endpointKey: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) { res.status(404).json({ error: 'Plugin not found' }); return; }

    if (plugin.status !== 'ready') {
      res.status(400).json({ error: `Plugin is not ready (current status: ${plugin.status})` });
      return;
    }

    const manifest = plugin.manifestJson;
    if (!manifest) { res.status(400).json({ error: 'Plugin manifest is missing' }); return; }

    const capabilities = manifest.capabilities ?? [];
    if (!capabilities.includes('webhooks.receive')) {
      res.status(400).json({ error: 'Plugin does not have the webhooks.receive capability' });
      return;
    }

    const declaredWebhooks = manifest.webhooks ?? [];
    const webhookDecl = declaredWebhooks.find((w: { endpointKey: string }) => w.endpointKey === endpointKey);
    if (!webhookDecl) {
      res.status(404).json({ error: `Webhook endpoint '${endpointKey}' is not declared by this plugin` });
      return;
    }

    const requestId = randomUUID();
    const rawHeaders: Record<string, string> = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (typeof value === 'string') rawHeaders[key] = value;
      else if (Array.isArray(value)) rawHeaders[key] = value.join(', ');
    }

    const stashedRaw = (req as unknown as { rawBody?: Buffer }).rawBody;
    const rawBody = stashedRaw ? stashedRaw.toString('utf-8') : '';
    const parsedBody = req.body as unknown;
    const payload = (req.body as Record<string, unknown> | undefined) ?? {};

    const startedAt = new Date();
    const db = this.pluginsService.db;
    const [delivery] = await db
      .insert(pluginWebhookDeliveries)
      .values({ pluginId: plugin.id, webhookKey: endpointKey, status: 'pending', payload, headers: rawHeaders, startedAt })
      .returning({ id: pluginWebhookDeliveries.id });

    try {
      await this.pluginsService.workerManager.call(plugin.id, 'handleWebhook', {
        endpointKey,
        headers: req.headers as Record<string, string | string[]>,
        rawBody,
        parsedBody,
        requestId,
      });

      const finishedAt = new Date();
      await db
        .update(pluginWebhookDeliveries)
        .set({ status: 'success', durationMs: finishedAt.getTime() - startedAt.getTime(), finishedAt })
        .where(eq(pluginWebhookDeliveries.id, delivery.id));

      res.status(200).json({ deliveryId: delivery.id, status: 'success' });
    } catch (err) {
      const finishedAt = new Date();
      const errorMessage = err instanceof Error ? err.message : String(err);
      await db
        .update(pluginWebhookDeliveries)
        .set({ status: 'failed', durationMs: finishedAt.getTime() - startedAt.getTime(), error: errorMessage, finishedAt })
        .where(eq(pluginWebhookDeliveries.id, delivery.id));

      res.status(502).json({ deliveryId: delivery.id, status: 'failed', error: errorMessage });
    }
  }

  /** GET /api/plugins/:pluginId/dashboard — aggregated health dashboard data. */
  @Get(':pluginId/dashboard')
  async dashboard(@Param('pluginId') pluginId: string) {
    const plugin = await this.pluginsService.resolvePlugin(pluginId);
    if (!plugin) throw new HttpException({ error: 'Plugin not found' }, HttpStatus.NOT_FOUND);

    // Worker diagnostics
    let worker: Record<string, unknown> | null = null;
    const handle = this.pluginsService.workerManager.getWorker(plugin.id);
    if (handle) {
      const diag = handle.diagnostics();
      worker = {
        status: diag.status, pid: diag.pid, uptime: diag.uptime,
        consecutiveCrashes: diag.consecutiveCrashes, totalCrashes: diag.totalCrashes,
        pendingRequests: diag.pendingRequests, lastCrashAt: diag.lastCrashAt, nextRestartAt: diag.nextRestartAt,
      };
    }

    // Recent job runs
    let recentJobRuns: unknown[] = [];
    try {
      const runs = await this.pluginsService.jobStore.listRunsByPlugin(plugin.id, undefined, 10);
      const jobs = await this.pluginsService.jobStore.listJobs(plugin.id);
      const jobKeyMap = new Map(jobs.map((j: { id: string; jobKey: string }) => [j.id, j.jobKey]));
      recentJobRuns = runs
        .sort((a: { createdAt: string | Date }, b: { createdAt: string | Date }) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .map((r: Record<string, unknown>) => ({
          id: r.id, jobId: r.jobId, jobKey: jobKeyMap.get(r.jobId as string) ?? undefined,
          trigger: r.trigger, status: r.status, durationMs: r.durationMs, error: r.error,
          startedAt: r.startedAt ? new Date(r.startedAt as string).toISOString() : null,
          finishedAt: r.finishedAt ? new Date(r.finishedAt as string).toISOString() : null,
          createdAt: new Date(r.createdAt as string).toISOString(),
        }));
    } catch { /* Job data unavailable */ }

    // Recent webhook deliveries
    const deliveryRows = await this.pluginsService.getRecentWebhookDeliveries(plugin.id, 10);
    const recentWebhookDeliveries = deliveryRows.map((d) => ({
      id: d.id, webhookKey: d.webhookKey, status: d.status, durationMs: d.durationMs, error: d.error,
      startedAt: d.startedAt ? d.startedAt.toISOString() : null,
      finishedAt: d.finishedAt ? d.finishedAt.toISOString() : null,
      createdAt: d.createdAt.toISOString(),
    }));

    // Health check
    const checks: Array<{ name: string; passed: boolean; message?: string }> = [];
    checks.push({ name: 'registry', passed: true, message: 'Plugin found in registry' });
    const hasValidManifest = Boolean(plugin.manifestJson?.id);
    checks.push({ name: 'manifest', passed: hasValidManifest, message: hasValidManifest ? 'Manifest is valid' : 'Manifest is invalid or missing' });
    const isHealthy = plugin.status === 'ready';
    checks.push({ name: 'status', passed: isHealthy, message: `Current status: ${plugin.status}` });
    if (plugin.lastError) {
      checks.push({ name: 'error_state', passed: false, message: plugin.lastError ?? undefined });
    }

    return {
      pluginId: plugin.id,
      worker,
      recentJobRuns,
      recentWebhookDeliveries,
      health: {
        pluginId: plugin.id, status: plugin.status,
        healthy: isHealthy && hasValidManifest && !plugin.lastError,
        checks, lastError: plugin.lastError ?? undefined,
      },
      checkedAt: new Date().toISOString(),
    };
  }
}
