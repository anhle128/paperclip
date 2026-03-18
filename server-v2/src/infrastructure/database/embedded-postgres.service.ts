import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

import { APP_CONFIG, type Config } from '../../config/index.js';

/**
 * Type for the embedded-postgres constructor (dynamically imported).
 * Matches the shape from the `embedded-postgres` npm package.
 */
type EmbeddedPostgresInstance = {
  initialise(): Promise<void>;
  start(): Promise<void>;
  stop(): Promise<void>;
};

type EmbeddedPostgresCtor = new (opts: {
  databaseDir: string;
  user: string;
  password: string;
  port: number;
  persistent: boolean;
  initdbFlags?: string[];
  onLog?: (message: unknown) => void;
  onError?: (message: unknown) => void;
}) => EmbeddedPostgresInstance;

/** Injection token for the active database connection string. */
export const DATABASE_CONNECTION_STRING = Symbol('DATABASE_CONNECTION_STRING');

/** Injection token for startup DB info (used in startup banner). */
export const STARTUP_DB_INFO = Symbol('STARTUP_DB_INFO');

export type StartupDbInfo =
  | { mode: 'external-postgres'; connectionString: string }
  | { mode: 'embedded-postgres'; dataDir: string; port: number };

/**
 * Manages the embedded PostgreSQL lifecycle.
 *
 * When no DATABASE_URL is configured, starts an embedded PostgreSQL instance.
 * Can also connect to an already-running embedded PG (e.g. from old server).
 * On shutdown, stops the embedded PG if this process started it.
 */
@Injectable()
export class EmbeddedPostgresService implements OnModuleDestroy {
  private instance: EmbeddedPostgresInstance | null = null;
  private startedByThisProcess = false;
  private resolvedConnectionString = '';
  private resolvedDbInfo: StartupDbInfo | null = null;

  constructor(
    @Inject(APP_CONFIG) private readonly config: Config,
  ) {}

  /** Returns the resolved connection string (external or embedded). */
  get connectionString(): string {
    return this.resolvedConnectionString;
  }

  /** Returns the startup DB info for banner display. */
  get dbInfo(): StartupDbInfo {
    if (!this.resolvedDbInfo) {
      throw new Error('EmbeddedPostgresService not initialized yet');
    }
    return this.resolvedDbInfo;
  }

  /**
   * Resolve the database connection string.
   * If config.databaseUrl is set, use external PG.
   * Otherwise, start or reuse embedded PG.
   */
  async resolve(): Promise<string> {
    if (this.config.databaseUrl) {
      this.resolvedConnectionString = this.config.databaseUrl;
      this.resolvedDbInfo = { mode: 'external-postgres', connectionString: this.config.databaseUrl };
      console.log('[EmbeddedPostgresService] Using external PostgreSQL via DATABASE_URL/config');
      return this.resolvedConnectionString;
    }

    return this.startEmbeddedPostgres();
  }

  /** Start or reuse embedded PostgreSQL, returning the connection string. */
  private async startEmbeddedPostgres(): Promise<string> {
    const moduleName = 'embedded-postgres';
    let EmbeddedPostgres: EmbeddedPostgresCtor;
    try {
      const mod = await import(moduleName);
      EmbeddedPostgres = mod.default as EmbeddedPostgresCtor;
    } catch {
      throw new Error(
        'Embedded PostgreSQL mode requires dependency `embedded-postgres`. ' +
        'Reinstall dependencies, or set DATABASE_URL for external Postgres.',
      );
    }

    const dataDir = resolve(this.config.embeddedPostgresDataDir);
    const configuredPort = this.config.embeddedPostgresPort;
    let port = configuredPort;

    const logBuffer: string[] = [];
    const LOG_BUFFER_LIMIT = 120;
    const verbose = process.env.PAPERCLIP_EMBEDDED_POSTGRES_VERBOSE === 'true';

    const appendLog = (message: unknown) => {
      const text = typeof message === 'string' ? message : message instanceof Error ? message.message : String(message ?? '');
      for (const lineRaw of text.split(/\r?\n/)) {
        const line = lineRaw.trim();
        if (!line) continue;
        logBuffer.push(line);
        if (logBuffer.length > LOG_BUFFER_LIMIT) {
          logBuffer.splice(0, logBuffer.length - LOG_BUFFER_LIMIT);
        }
        if (verbose) {
          console.log(`[embedded-postgres] ${line}`);
        }
      }
    };

    const logFailure = (phase: 'initialise' | 'start', err: unknown) => {
      if (logBuffer.length > 0) {
        console.error(`[EmbeddedPostgresService] Embedded PostgreSQL ${phase} failed; recent logs:`, logBuffer.slice(-20));
      }
    };

    if (this.config.databaseMode === 'postgres') {
      console.warn('[EmbeddedPostgresService] Database mode is postgres but no connection string set; falling back to embedded PostgreSQL');
    }

    const clusterVersionFile = resolve(dataDir, 'PG_VERSION');
    const clusterAlreadyInitialized = existsSync(clusterVersionFile);
    const postmasterPidFile = resolve(dataDir, 'postmaster.pid');

    const runningPid = this.getRunningPid(postmasterPidFile);

    if (runningPid) {
      console.warn(`[EmbeddedPostgresService] Embedded PostgreSQL already running; reusing existing process (pid=${runningPid}, port=${port})`);
    } else {
      // Detect free port
      const { default: detectPort } = await import('detect-port');
      const detectedPort = await detectPort(configuredPort);
      if (detectedPort !== configuredPort) {
        console.warn(`[EmbeddedPostgresService] Port in use; using next free port (requested=${configuredPort}, selected=${detectedPort})`);
      }
      port = detectedPort;

      console.log(`[EmbeddedPostgresService] Using embedded PostgreSQL (dataDir=${dataDir}, port=${port})`);

      this.instance = new EmbeddedPostgres({
        databaseDir: dataDir,
        user: 'paperclip',
        password: 'paperclip',
        port,
        persistent: true,
        initdbFlags: ['--encoding=UTF8', '--locale=C'],
        onLog: appendLog,
        onError: appendLog,
      });

      if (!clusterAlreadyInitialized) {
        try {
          await this.instance.initialise();
        } catch (err) {
          logFailure('initialise', err);
          throw err;
        }
      } else {
        console.log(`[EmbeddedPostgresService] Cluster already exists (${clusterVersionFile}); skipping init`);
      }

      if (existsSync(postmasterPidFile)) {
        console.warn('[EmbeddedPostgresService] Removing stale lock file');
        rmSync(postmasterPidFile, { force: true });
      }

      try {
        await this.instance.start();
      } catch (err) {
        logFailure('start', err);
        throw err;
      }
      this.startedByThisProcess = true;
    }

    // Ensure the paperclip database exists
    const { ensurePostgresDatabase } = await import('@paperclipai/db');
    const adminConnStr = `postgres://paperclip:paperclip@127.0.0.1:${port}/postgres`;
    const dbStatus = await ensurePostgresDatabase(adminConnStr, 'paperclip');
    if (dbStatus === 'created') {
      console.log('[EmbeddedPostgresService] Created embedded PostgreSQL database: paperclip');
    }

    this.resolvedConnectionString = `postgres://paperclip:paperclip@127.0.0.1:${port}/paperclip`;
    this.resolvedDbInfo = { mode: 'embedded-postgres', dataDir, port };

    return this.resolvedConnectionString;
  }

  /** Check if an embedded PG process is already running via postmaster.pid. */
  private getRunningPid(postmasterPidFile: string): number | null {
    if (!existsSync(postmasterPidFile)) return null;
    try {
      const pidLine = readFileSync(postmasterPidFile, 'utf8').split('\n')[0]?.trim();
      const pid = Number(pidLine);
      if (!Number.isInteger(pid) || pid <= 0) return null;
      try {
        process.kill(pid, 0);
        return pid;
      } catch {
        return null;
      }
    } catch {
      return null;
    }
  }

  /** Stop embedded PostgreSQL on module destroy (only if this process started it). */
  async onModuleDestroy(): Promise<void> {
    if (this.instance && this.startedByThisProcess) {
      console.log('[EmbeddedPostgresService] Stopping embedded PostgreSQL');
      try {
        await this.instance.stop();
      } catch (err) {
        console.error('[EmbeddedPostgresService] Failed to stop embedded PostgreSQL cleanly', err);
      }
    }
  }
}
