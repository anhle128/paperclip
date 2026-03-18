import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';

import { APP_CONFIG, type Config } from '../../config/index.js';
import { AUTH_READY } from '../auth/index.js';
import { STARTUP_DB_INFO, type StartupDbInfo } from '../database/index.js';
import { MigrationService } from './migration.service.js';

/**
 * Orchestrates server-v2 startup lifecycle:
 * 1. DB connect (handled by DatabaseModule)
 * 2. Migration check
 * 3. Auth init (handled by AuthModule)
 * 4. Plugin load (handled by PluginBridgeModule)
 * 5. Heartbeat start (handled by HeartbeatModule)
 * 6. Print startup banner
 */
@Injectable()
export class StartupLifecycleService implements OnModuleInit {
  constructor(
    @Inject(APP_CONFIG) private readonly config: Config,
    @Inject(AUTH_READY) private readonly authReady: boolean,
    @Inject(STARTUP_DB_INFO) private readonly dbInfo: StartupDbInfo,
    @Inject(MigrationService) private readonly migrationService: MigrationService,
  ) {}

  async onModuleInit(): Promise<void> {
    // Run migrations
    await this.migrationService.run();

    // Validate deployment mode constraints
    this.validateDeploymentMode();

    // Print startup banner
    this.printBanner();
  }

  private validateDeploymentMode(): void {
    const { deploymentMode, deploymentExposure, host } = this.config;

    if (deploymentMode === 'local_trusted' && !this.isLoopbackHost(host)) {
      throw new Error(
        `local_trusted mode requires loopback host binding (received: ${host}). ` +
        'Use authenticated mode for non-loopback deployments.',
      );
    }

    if (deploymentMode === 'local_trusted' && deploymentExposure !== 'private') {
      throw new Error('local_trusted mode only supports private exposure');
    }
  }

  private isLoopbackHost(host: string): boolean {
    const normalized = host.trim().toLowerCase();
    return normalized === '127.0.0.1' || normalized === 'localhost' || normalized === '::1';
  }

  private printBanner(): void {
    const port = this.config.port;
    const baseHost = this.config.host === '0.0.0.0' ? 'localhost' : this.config.host;
    const baseUrl = `http://${baseHost}:${port}`;

    const dbMode = this.dbInfo.mode === 'embedded-postgres' ? 'embedded-postgres' : 'external-postgres';
    const dbDetails = this.dbInfo.mode === 'embedded-postgres'
      ? `${this.dbInfo.dataDir} (pg:${this.dbInfo.port})`
      : this.redactConnectionString(this.dbInfo.connectionString);

    const lines = [
      '',
      '  ╔══════════════════════════════════════════════════╗',
      '  ║         PAPERCLIP SERVER-V2 (NestJS)            ║',
      '  ╚══════════════════════════════════════════════════╝',
      `  Mode:        ${this.config.deploymentMode} (${this.config.deploymentExposure})`,
      `  Auth:        ${this.authReady ? 'ready' : 'not-ready'}`,
      `  Server:      ${baseUrl}`,
      `  API:         ${baseUrl}/api (health: ${baseUrl}/api/health)`,
      `  Database:    ${dbMode}`,
      `  DB Details:  ${dbDetails}`,
      `  Migrations:  ${this.migrationService.migrationSummary}`,
      `  Heartbeat:   ${this.config.heartbeatSchedulerEnabled ? `enabled (${this.config.heartbeatSchedulerIntervalMs}ms)` : 'disabled'}`,
      `  DB Backup:   ${this.config.databaseBackupEnabled ? `enabled (every ${this.config.databaseBackupIntervalMinutes}m, keep ${this.config.databaseBackupRetentionDays}d)` : 'disabled'}`,
      '  ──────────────────────────────────────────────────',
      '',
    ];

    console.log(lines.join('\n'));
  }

  private redactConnectionString(raw: string): string {
    try {
      const u = new URL(raw);
      const user = u.username || 'user';
      return `${u.protocol}//${user}:***@${u.host}${u.pathname}`;
    } catch {
      return '<invalid DATABASE_URL>';
    }
  }
}
