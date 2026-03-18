# Server V2 Plugin Bridge and Runtime Specification

## Purpose
Plugin system bridged from old server as infrastructure adapter. Heartbeat execution engine, WebSocket gateway, and auth integration wired into NestJS lifecycle.

## Requirements

### Requirement: Plugin Bridge Service (BRIDGE-1)
The system SHALL wrap old server plugin factory functions as NestJS injectables.

#### Scenario: Plugin bridge module import
- **GIVEN** old server exports plugin factory functions
- **WHEN** PluginBridgeModule is imported in server-v2
- **THEN** it wraps: pluginLoader, pluginLifecycleManager, createPluginWorkerManager, createPluginJobScheduler, pluginJobStore, createPluginToolDispatcher, createPluginEventBus, createPluginJobCoordinator
- Exposes them as NestJS injectable services
- Old server adds barrel exports in `server/src/services/index.ts` (minimal change)

### Requirement: Plugin Routes Through NestJS (BRIDGE-2)
The system SHALL expose plugin CRUD and management through NestJS controllers.

#### Scenario: Plugin operations
- **GIVEN** PluginsController at `/api/companies/:companyId/plugins`
- **WHEN** plugin CRUD, install, uninstall, enable, disable, job, tool operations are called
- **THEN** delegates to PluginBridgeService which calls old factory functions
- Same response shapes as old server (2219 LOC route)
- Plugin UI static routes bridged similarly

### Requirement: Heartbeat Service (BRIDGE-3)
The system SHALL run heartbeat scheduling via NestJS lifecycle.

#### Scenario: Heartbeat on startup
- **GIVEN** HeartbeatService wrapping old heartbeat logic
- **WHEN** NestJS app starts
- **THEN** heartbeat scheduler ticks on configured interval
- Orphan reaping, queued run resumption on startup
- Uses `@nestjs/schedule` or raw setInterval (matching old server)

### Requirement: Workspace Runtime (BRIDGE-4)
The system SHALL reconcile persisted runtime services on startup.

#### Scenario: Runtime reconciliation
- **GIVEN** workspace runtime reconciliation
- **WHEN** server starts
- **THEN** persisted runtime services reconciled (same as old server startup)

### Requirement: WebSocket Gateway (BRIDGE-5)
The system SHALL provide a WebSocket gateway for live events.

#### Scenario: WebSocket client connection
- **GIVEN** LiveEventsGateway using `@nestjs/websockets`
- **WHEN** clients connect to WebSocket
- **THEN** receives same live events (company-scoped)
- Deployment mode awareness for auth on WS connections
- Same event shapes as old server

### Requirement: Auth Integration (BRIDGE-6)
The system SHALL integrate Better Auth for authenticated deployment mode.

#### Scenario: Auth in authenticated mode
- **GIVEN** Better Auth for authenticated mode
- **WHEN** server starts in authenticated mode
- **THEN** Better Auth handler mounted at `/api/auth/*`
- Session resolution available to ActorGuard
- Board claim flow functional
- Local trusted mode: implicit local-board principal

### Requirement: Embedded PostgreSQL Support (BRIDGE-7)
The system SHALL fall back to embedded PostgreSQL when no DATABASE_URL is set.

#### Scenario: No DATABASE_URL configured
- **GIVEN** no DATABASE_URL set
- **WHEN** server-v2 starts
- **THEN** falls back to embedded PostgreSQL (same logic as old server)
- Or connects to already-running embedded PG instance from old server
- Migration check on startup

### Requirement: Startup Lifecycle (BRIDGE-8)
The system SHALL follow a defined startup and shutdown sequence.

#### Scenario: Application startup
- **GIVEN** NestJS lifecycle hooks (onModuleInit, onApplicationBootstrap)
- **WHEN** app starts
- **THEN** sequence: DB connect -> migrations check -> auth init -> plugin load -> heartbeat start -> listen
- Shutdown: plugin cleanup -> heartbeat stop -> embedded PG stop
- Startup banner printed with server-v2 label

### Requirement: Database Backup Scheduler (BRIDGE-9)
The system SHALL run periodic database backups.

#### Scenario: Backup scheduling
- **GIVEN** backup config enabled
- **WHEN** server runs
- **THEN** periodic backup same as old server
- Uses existing `runDatabaseBackup` from `@paperclipai/db`
