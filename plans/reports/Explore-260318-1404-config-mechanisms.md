# Config Mechanisms: Old vs New Server Analysis

## Overview
The old server (Express) uses a direct config loading approach, while server-v2 (NestJS) wraps the old server's config system via dependency injection. Both systems ultimately call the same `loadConfig()` function.

---

## OLD SERVER (server/src/)

### Entry Point: `server/src/index.ts`
- Calls `loadConfig()` to read config
- Uses config properties directly (e.g., `config.port`, `config.databaseMode`)
- Config is passed to `createApp()` as structured options object

### Config Resolution: `server/src/config.ts`

**Stack Order (highest to lowest priority):**
1. **Environment variables** (dotenv files: `PAPERCLIP_ENV_FILE_PATH`, then `CWD_ENV_PATH`)
2. **Process environment variables** (e.g., `PAPERCLIP_*` prefixed)
3. **Config file** (JSON, validated with Zod schema)
4. **Defaults** (hardcoded in schema)

**Key Behaviors:**
- Loads `.env` from two locations (in order):
  - `~/.paperclip/.env` (via `resolvePaperclipEnvPath()`)
  - `./.env` (current working directory)
- Both are loaded with `override: false`, meaning first load wins
- Environment variables always override file config

### Config File Resolution: `server/src/config-file.ts`
- Path resolution: `resolvePaperclipConfigPath()`
- Searches ancestors for `.paperclip/config.json` starting from CWD
- Falls back to `~/.paperclip/instances/{INSTANCE_ID}/config.json`
- Validates with `paperclipConfigSchema` from shared package
- Returns `null` on parse failure (non-blocking)

### Config Schema: `packages/shared/src/config-schema.ts`

**Main Schema Sections:**
- `$meta`: version, updatedAt, source (onboard|configure|doctor)
- `database`: mode, connectionString, embeddedPostgres settings, backup config
- `server`: deploymentMode, exposure, host, port, allowedHostnames, serveUi
- `auth`: baseUrlMode, publicBaseUrl, disableSignUp
- `storage`: provider (local_disk|s3), localDisk.baseDir, s3 settings
- `secrets`: provider (local_encrypted), strictMode, keyFilePath
- `logging`: mode (file|cloud), logDir
- `llm`: provider (claude|openai), apiKey

**Custom Validations** (superRefine):
- local_trusted mode → exposure must be "private"
- authenticated + exposure=public → baseUrlMode must be "explicit"
- baseUrlMode=explicit → publicBaseUrl required
- exposure=public → publicBaseUrl required

### Home Paths: `server/src/home-paths.ts`
- Base home: `~/.paperclip/` (or `PAPERCLIP_HOME`)
- Instance root: `~/.paperclip/instances/{INSTANCE_ID}/` (default instance ID = "default")
- Default locations:
  - Config: `~/.paperclip/instances/default/config.json`
  - Database: `~/.paperclip/instances/default/db/`
  - Secrets key: `~/.paperclip/instances/default/secrets/master.key`
  - Storage: `~/.paperclip/instances/default/data/storage/`
  - Backups: `~/.paperclip/instances/default/data/backups/`
  - Logs: `~/.paperclip/instances/default/logs/`

### Exported Config Interface: `server/src/config.ts` (lines 41-73)
```
interface Config {
  deploymentMode, deploymentExposure, host, port, allowedHostnames
  authBaseUrlMode, authPublicBaseUrl, authDisableSignUp
  databaseMode, databaseUrl, embeddedPostgresDataDir, embeddedPostgresPort
  databaseBackupEnabled, databaseBackupIntervalMinutes, databaseBackupRetentionDays, databaseBackupDir
  serveUi, uiDevMiddleware
  secretsProvider, secretsStrictMode, secretsMasterKeyFilePath
  storageProvider, storageLocalDiskBaseDir, storageS3* (bucket, region, endpoint, prefix, forcePathStyle)
  heartbeatSchedulerEnabled, heartbeatSchedulerIntervalMs
  companyDeletionEnabled
}
```

---

## NEW SERVER (server-v2/src/)

### Architecture: NestJS with DI

**Files:**
- `server-v2/src/config/config.module.ts` — NestJS module with DI provider
- `server-v2/src/config/index.ts` — Exports `ConfigModule`, `APP_CONFIG` symbol, `Config` type
- `server-v2/src/main.ts` — Bootstrap entry point

### Config Module: `server-v2/src/config/config.module.ts`

**How It Works:**
1. Global `@Global()` NestJS module
2. Provides `APP_CONFIG` symbol (injected as `@Inject(APP_CONFIG) config: Config`)
3. Uses factory function that calls old server's `loadConfig()` directly
4. **Override only:** port defaults to 3200 instead of 3100 (old server default)
   - Only applied if `process.env.PORT` is NOT set AND `config.port === 3100`

**Provider Code:**
```typescript
useFactory: (): Config => {
  const config = loadConfig();
  const explicitPort = process.env.PORT || config.port !== 3100;
  return {
    ...config,
    port: explicitPort ? config.port : 3200,
  };
}
```

### Bootstrap: `server-v2/src/main.ts`

**Flow:**
1. Create NestJS app from `AppModule`
2. Use WebSocket adapter (`@nestjs/platform-ws`)
3. Set global API prefix `/api` (exclude `llms/*`)
4. Enable shutdown hooks
5. Get config from DI: `app.get<Config>(APP_CONFIG)`
6. Listen on `config.port`

### Usage Pattern in server-v2

Config is injected into services/controllers via NestJS DI:
```typescript
@Inject(APP_CONFIG) private readonly config: Config
```

**Services using APP_CONFIG:**
- `EmbeddedPostgresService` — database setup
- `ActorGuard` — deployment mode & hostname validation
- `BetterAuthController` — auth configuration
- (Other infrastructure modules)

---

## Key Differences

| Aspect | Old Server | New Server |
|--------|-----------|-----------|
| **Framework** | Express | NestJS |
| **Config Loading** | Direct in `startServer()` | Wrapped in ConfigModule factory |
| **Dependency Injection** | None (passed as params) | NestJS DI via `APP_CONFIG` symbol |
| **Port Default** | 3100 | 3200 (conditional override) |
| **Config Source** | Same as new (file → env → defaults) | Same (delegates to old server's `loadConfig()`) |
| **Re-export Type** | Exported from config.ts | Re-exported from config.module.ts |

---

## Config Resolution Priority (Both Servers)

1. **dotenv files** (loaded silently, no override)
   - `~/.paperclip/.env`
   - `./.env` (if different from above)

2. **Environment variables** (`PAPERCLIP_*` and special ones like `DATABASE_URL`, `HOST`, `PORT`)

3. **Config file** (`~/.paperclip/instances/default/config.json` or found via ancestor search)

4. **Schema defaults**

---

## Environment Variables Summary

**Server:**
- `HOST` (default: 127.0.0.1)
- `PORT` (default: 3100 old, 3200 new)
- `PAPERCLIP_DEPLOYMENT_MODE` (local_trusted | authenticated)
- `PAPERCLIP_DEPLOYMENT_EXPOSURE` (private | public)
- `PAPERCLIP_ALLOWED_HOSTNAMES` (comma-separated)
- `PAPERCLIP_AUTH_*` (baseUrlMode, publicBaseUrl, disableSignUp, etc.)

**Database:**
- `DATABASE_URL` (postgres connection string)
- `PAPERCLIP_DB_BACKUP_*` (enabled, interval, retention, dir)

**Storage:**
- `PAPERCLIP_STORAGE_PROVIDER` (local_disk | s3)
- `PAPERCLIP_STORAGE_LOCAL_DIR`, `PAPERCLIP_STORAGE_S3_*`

**Secrets:**
- `PAPERCLIP_SECRETS_PROVIDER` (local_encrypted)
- `PAPERCLIP_SECRETS_STRICT_MODE` (true | false)
- `PAPERCLIP_SECRETS_MASTER_KEY_FILE`

**Other:**
- `PAPERCLIP_MIGRATION_AUTO_APPLY`, `PAPERCLIP_MIGRATION_PROMPT`
- `HEARTBEAT_SCHEDULER_ENABLED`, `HEARTBEAT_SCHEDULER_INTERVAL_MS`
- `PAPERCLIP_ENABLE_COMPANY_DELETION`
- `SERVE_UI`, `PAPERCLIP_UI_DEV_MIDDLEWARE`

---

## Files to Reference

| File | Purpose |
|------|---------|
| `/server/src/config.ts` | Main config loading logic (275 lines) |
| `/server/src/config-file.ts` | Config file reading & validation (16 lines) |
| `/server/src/paths.ts` | Config file path resolution (35 lines) |
| `/server/src/home-paths.ts` | Instance/home directory paths (67 lines) |
| `/packages/shared/src/config-schema.ts` | Zod schemas & types (179 lines) |
| `/server-v2/src/config/config.module.ts` | NestJS wrapper (36 lines) |
| `/server-v2/src/config/index.ts` | Exports (1 line) |
| `/server-v2/src/main.ts` | Bootstrap (31 lines) |

---

## Unresolved Questions

None at this time. Config mechanism is fully transparent.
