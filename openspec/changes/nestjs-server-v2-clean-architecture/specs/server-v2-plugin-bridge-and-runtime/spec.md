## server-v2-plugin-bridge-and-runtime

### Overview
Plugin system bridged from old server as infrastructure adapter. Heartbeat execution engine, WebSocket gateway, and auth integration wired into NestJS lifecycle.

### Requirements

**BRIDGE-1: Plugin bridge service**
- Given old server exports plugin factory functions
- When PluginBridgeModule is imported in server-v2
- Then it wraps: pluginLoader, pluginLifecycleManager, createPluginWorkerManager, createPluginJobScheduler, pluginJobStore, createPluginToolDispatcher, createPluginEventBus, createPluginJobCoordinator
- Exposes them as NestJS injectable services
- Old server adds barrel exports in `server/src/services/index.ts` (minimal change)

**BRIDGE-2: Plugin routes through NestJS**
- Given PluginsController at `/api/companies/:companyId/plugins`
- When plugin CRUD, install, uninstall, enable, disable, job, tool operations are called
- Then delegates to PluginBridgeService which calls old factory functions
- Same response shapes as old server (2219 LOC route)
- Plugin UI static routes bridged similarly

**BRIDGE-3: Heartbeat service**
- Given HeartbeatService wrapping old heartbeat logic
- When NestJS app starts
- Then heartbeat scheduler ticks on configured interval
- Orphan reaping, queued run resumption on startup
- Uses `@nestjs/schedule` or raw setInterval (matching old server)

**BRIDGE-4: Workspace runtime**
- Given workspace runtime reconciliation
- When server starts
- Then persisted runtime services reconciled (same as old server startup)

**BRIDGE-5: WebSocket gateway**
- Given LiveEventsGateway using `@nestjs/websockets`
- When clients connect to WebSocket
- Then receives same live events (company-scoped)
- Deployment mode awareness for auth on WS connections
- Same event shapes as old server

**BRIDGE-6: Auth integration**
- Given Better Auth for authenticated mode
- When server starts in authenticated mode
- Then Better Auth handler mounted at `/api/auth/*`
- Session resolution available to ActorGuard
- Board claim flow functional
- Local trusted mode: implicit local-board principal

**BRIDGE-7: Embedded PostgreSQL support**
- Given no DATABASE_URL set
- When server-v2 starts
- Then falls back to embedded PostgreSQL (same logic as old server)
- Or connects to already-running embedded PG instance from old server
- Migration check on startup

**BRIDGE-8: Startup lifecycle**
- Given NestJS lifecycle hooks (onModuleInit, onApplicationBootstrap)
- When app starts
- Then sequence: DB connect → migrations check → auth init → plugin load → heartbeat start → listen
- Shutdown: plugin cleanup → heartbeat stop → embedded PG stop
- Startup banner printed with server-v2 label

**BRIDGE-9: Database backup scheduler**
- Given backup config enabled
- When server runs
- Then periodic backup same as old server
- Uses existing `runDatabaseBackup` from `@paperclipai/db`
