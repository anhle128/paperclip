# PRD: NestJS Server V2 — Clean Architecture Migration

## Introduction

Migrate Paperclip's Express server (~35K LOC) to a new `server-v2/` package using NestJS with clean architecture. The current server has routes embedding Drizzle queries, services mixing business logic with data access, and no clear boundaries between concerns. This makes unit testing difficult, increases blast radius of changes, and slows onboarding.

The new server runs alongside the old one (`:3200` vs `:3100`) during migration, maintains identical API surface, reuses `@paperclipai/db` via repository pattern, and bridges the plugin system (~11K LOC) as an infrastructure adapter rather than rewriting it.

**Key constraints:**
- No changes to existing `server/` package beyond minimal barrel exports
- No UI changes — UI points to whichever server via config
- No new database tables or migrations
- No full DDD — pragmatic clean architecture only
- Express (not Fastify) — sufficient for orchestration workloads

## Goals

- Establish clear module boundaries — each domain area is a self-contained NestJS module
- Enable dependency inversion — business logic depends on port interfaces, not Drizzle directly
- Improve testability — use cases testable with mock repositories
- Improve discoverability — NestJS conventions (controllers, services, modules) are well-documented
- Maintain 100% API parity — identical routes, request/response shapes, status codes
- Enable parallel development — new contributors work on isolated modules
- Run both servers simultaneously sharing same database during transition

## User Stories

### US-001: Project Scaffold and Workspace Integration
**Description:** As a developer, I want a properly configured `server-v2/` NestJS package in the monorepo so that I can start building modules.

**Acceptance Criteria:**
- [ ] `server-v2/` directory exists with `package.json` (name: `@paperclipai/server-v2`)
- [ ] Dependencies: `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express`, `rxjs`, `zod`, `pino`, `pino-http`
- [ ] Dev dependencies: `@nestjs/cli`, `@nestjs/testing`, `vitest`
- [ ] `tsconfig.json` extends `tsconfig.base.json`
- [ ] `pnpm-workspace.yaml` includes `server-v2`
- [ ] Root `package.json` has `dev:server-v2` script
- [ ] `pnpm install && pnpm build` succeeds in server-v2
- [ ] Typecheck passes

### US-002: Clean Architecture Folder Structure
**Description:** As a developer, I want a clear folder structure so I know where each type of code belongs.

**Acceptance Criteria:**
- [ ] `server-v2/src/` contains: `core/`, `modules/`, `infrastructure/`, `common/`, `config/`
- [ ] Each directory has barrel `index.ts` exports
- [ ] `core/entities/` has TypeScript interfaces (not classes) for: Company, Agent, Issue, Project, Goal, Approval, Cost, Asset, Activity
- [ ] `core/ports/` has repository interfaces with Symbol injection tokens (e.g. `COMPANY_REPO`)
- [ ] Dependency rule enforced: core/ has zero imports from outside core/
- [ ] Typecheck passes

### US-003: Database Module
**Description:** As a developer, I need database access via NestJS DI so that repositories can use Drizzle.

**Acceptance Criteria:**
- [ ] `DatabaseModule` provides `Db` instance via injection token `DATABASE`
- [ ] Uses `createDb()` from `@paperclipai/db`
- [ ] Connection string resolved from config (same logic as old server)
- [ ] Module is `@Global()` so all feature modules can inject it
- [ ] Typecheck passes

### US-004: Config Module
**Description:** As a developer, I need typed config values available via DI.

**Acceptance Criteria:**
- [ ] `ConfigModule` wraps existing `loadConfig()` function
- [ ] Provides typed values: port, deploymentMode, deploymentExposure, dbUrl, etc.
- [ ] Config resolution matches old server: config file → env vars → defaults
- [ ] Typecheck passes

### US-005: Actor Guard and Decorator
**Description:** As a developer, I need request actor resolution so controllers know who is making requests.

**Acceptance Criteria:**
- [ ] `ActorGuard` applied globally resolves actor from request (board/agent/none)
- [ ] Same auth logic as `server/src/middleware/auth.ts`: API key hash lookup, JWT verify, session resolve
- [ ] `@CurrentActor()` param decorator extracts actor from request object
- [ ] `@Public()` decorator skips auth for health and public endpoints
- [ ] Typecheck passes

### US-006: Global Pipes, Filters, Interceptors
**Description:** As a developer, I need consistent validation, error handling, and logging.

**Acceptance Criteria:**
- [ ] `ZodValidationPipe` validates request bodies against Zod schemas
- [ ] `HttpExceptionFilter` returns consistent error format: `{ error: string }`
- [ ] `LoggingInterceptor` uses Pino, matches old server log format
- [ ] Invalid body returns 400 with error message
- [ ] Typecheck passes

### US-007: Health Module
**Description:** As an operator, I want a health endpoint on the new server to verify it's running.

**Acceptance Criteria:**
- [ ] `GET /api/health` returns same JSON shape: `{ status, deploymentMode, deploymentExposure, authReady, bootstrapStatus, features }`
- [ ] Response identical to old server's health endpoint
- [ ] Unit tests with mocked dependencies pass
- [ ] Curl parity test: `diff <(curl :3100/api/health) <(curl :3200/api/health)` matches
- [ ] Typecheck passes

### US-008: Dual Server Running
**Description:** As a developer, I want both servers running simultaneously during migration.

**Acceptance Criteria:**
- [ ] `main.ts` bootstraps NestJS app on port 3200
- [ ] Global pipes, guards, filters registered in bootstrap
- [ ] Old server `:3100` and new server `:3200` both respond independently
- [ ] Both connect to same database (external PG or embedded PG)
- [ ] Typecheck passes

### US-009: Dashboard Module
**Description:** As a UI consumer, I need dashboard stats from the new server.

**Acceptance Criteria:**
- [ ] `DashboardController` at `/api/dashboard`
- [ ] Returns same aggregated data shape as old server
- [ ] Uses IDashboardRepository port → DrizzleDashboardRepository
- [ ] Unit tests pass
- [ ] Curl parity test against old server matches
- [ ] Typecheck passes

### US-010: Sidebar Badges Module
**Description:** As a UI consumer, I need badge counts from the new server.

**Acceptance Criteria:**
- [ ] `SidebarBadgesController` at `/api/sidebar-badges`
- [ ] Returns badge counts matching old server
- [ ] Unit tests pass
- [ ] Curl parity test matches
- [ ] Typecheck passes

### US-011: Goals Module
**Description:** As a UI consumer, I need goals CRUD from the new server.

**Acceptance Criteria:**
- [ ] `GoalsController` at `/api/companies/:companyId/goals`
- [ ] CRUD operations: list, get, create, update, delete
- [ ] Uses IGoalRepository port → DrizzleGoalRepository
- [ ] Zod DTOs for create/update validation
- [ ] Board actor required for mutations
- [ ] Unit tests pass
- [ ] Curl parity tests match old server
- [ ] Typecheck passes

### US-012: Activity Module
**Description:** As a UI consumer, I need paginated activity logs from the new server.

**Acceptance Criteria:**
- [ ] `ActivityController` at `/api/companies/:companyId/activity`
- [ ] Returns paginated activity log matching old server shape
- [ ] Filter DTOs for query parameters
- [ ] Unit tests pass
- [ ] Curl parity test matches
- [ ] Typecheck passes

### US-013: LLMs Module
**Description:** As an external consumer, I need LLM discovery endpoints from the new server.

**Acceptance Criteria:**
- [ ] `LlmsController` serves `/llms.txt` and `/.well-known/` routes
- [ ] Returns same content as old server
- [ ] Minimal logic — static content serving
- [ ] Typecheck passes

### US-014: Companies Module
**Description:** As a UI consumer, I need companies CRUD from the new server.

**Acceptance Criteria:**
- [ ] `CompaniesController` at `/api/companies`
- [ ] CRUD: list, get, create, update, delete
- [ ] Uses ICompanyRepository port → DrizzleCompanyRepository
- [ ] Board actor required for mutations (BoardMutationGuard)
- [ ] Zod DTOs for create/update
- [ ] Unit tests pass
- [ ] Curl parity tests match
- [ ] Typecheck passes

### US-015: Projects Module
**Description:** As a UI consumer, I need projects CRUD with shortname resolution.

**Acceptance Criteria:**
- [ ] `ProjectsController` at `/api/companies/:companyId/projects`
- [ ] CRUD + shortname resolution with collision handling
- [ ] Uses IProjectRepository port → DrizzleProjectRepository
- [ ] Shortname generation logic preserved from old server
- [ ] Unit tests pass
- [ ] Curl parity tests match
- [ ] Typecheck passes

### US-016: Costs Module
**Description:** As a UI consumer, I need cost data with budget calculations.

**Acceptance Criteria:**
- [ ] `CostsController` at `/api/companies/:companyId/costs`
- [ ] Cost queries return data with budget calculations
- [ ] Uses ICostRepository port → DrizzleCostRepository
- [ ] Budget calculation logic preserved from old server
- [ ] Unit tests pass
- [ ] Curl parity tests match
- [ ] Typecheck passes

### US-017: Secrets Module
**Description:** As a UI consumer, I need secret management from the new server.

**Acceptance Criteria:**
- [ ] `SecretsController` at `/api/companies/:companyId/secrets`
- [ ] CRUD operations using existing encrypted provider
- [ ] Same response shapes as old server
- [ ] Secret values never returned in plaintext in list/get responses
- [ ] Unit tests pass
- [ ] Curl parity tests match
- [ ] Typecheck passes

### US-018: Approvals Module
**Description:** As a UI consumer, I need approval workflows from the new server.

**Acceptance Criteria:**
- [ ] `ApprovalsController` at `/api/companies/:companyId/approvals`
- [ ] Approval policy logic preserved — same state transitions
- [ ] Uses IApprovalRepository port → DrizzleApprovalRepository
- [ ] Unit tests pass
- [ ] Curl parity tests match
- [ ] Typecheck passes

### US-019: Assets Module
**Description:** As a UI consumer, I need file upload/download from the new server.

**Acceptance Criteria:**
- [ ] `AssetsController` at `/api/companies/:companyId/assets`
- [ ] Upload, download, list operations
- [ ] Uses IStorageService port → local disk or S3 provider
- [ ] Same multipart upload handling as old server
- [ ] Unit tests pass
- [ ] Curl parity tests match
- [ ] Typecheck passes

### US-020: Agents Module
**Description:** As a UI consumer, I need full agent management from the new server.

**Acceptance Criteria:**
- [ ] `AgentsController` at `/api/companies/:companyId/agents`
- [ ] Operations: hire, fire, update, list, get, test-environment, adapter operations
- [ ] AgentsService orchestrates: IAgentRepository, adapter registry, approval checks
- [ ] Agent status transitions preserved: pending_approval → active → terminated
- [ ] Adapter test-environment calls bridged to existing adapter modules
- [ ] Break into sub-services if controller exceeds 200 LOC
- [ ] Unit tests pass
- [ ] Curl parity tests on critical flows match
- [ ] Typecheck passes

### US-021: Issues Module
**Description:** As a UI consumer, I need full issue management from the new server.

**Acceptance Criteria:**
- [ ] `IssuesController` at `/api/companies/:companyId/issues`
- [ ] CRUD, checkout, wakeup, status transitions, file attachment operations
- [ ] IssuesService handles: status machine, assignment, approval integration, goal fallback
- [ ] Checkout/wakeup sub-routes preserved
- [ ] Storage integration for file attachments via IStorageService port
- [ ] Break into sub-services if service exceeds 200 LOC
- [ ] Unit tests pass
- [ ] Curl parity tests on critical flows match
- [ ] Typecheck passes

### US-022: Access Module
**Description:** As a UI consumer, I need access management (invites, membership, roles, board claim) from the new server.

**Acceptance Criteria:**
- [ ] `AccessController` at `/api/access`
- [ ] Operations: invite, membership, role, bootstrap, board-claim
- [ ] Decomposed into sub-services: InviteService, MembershipService, RoleService, BoardClaimService
- [ ] Deployment mode awareness (local_trusted vs authenticated)
- [ ] Board claim flow preserved
- [ ] Unit tests pass
- [ ] Curl parity tests on critical flows match
- [ ] Typecheck passes

### US-023: Company Member Guard
**Description:** As a developer, I need reusable authorization for company-scoped routes.

**Acceptance Criteria:**
- [ ] `CompanyMemberGuard` validates company membership/ownership
- [ ] Reusable across all company-scoped modules (agents, issues, projects, etc.)
- [ ] Same authorization logic as old server
- [ ] Unit tests pass
- [ ] Typecheck passes

### US-024: Plugin Bridge Module
**Description:** As a developer, I need the plugin system available in server-v2 without rewriting it.

**Acceptance Criteria:**
- [ ] Old server adds barrel exports in `server/src/services/index.ts` for plugin factory functions
- [ ] `PluginBridgeModule` wraps: pluginLoader, pluginLifecycleManager, createPluginWorkerManager, createPluginJobScheduler, pluginJobStore, createPluginToolDispatcher, createPluginEventBus, createPluginJobCoordinator
- [ ] Exposed as NestJS injectable services
- [ ] Typecheck passes

### US-025: Plugin Routes
**Description:** As a UI consumer, I need plugin CRUD operations from the new server.

**Acceptance Criteria:**
- [ ] `PluginsController` at `/api/companies/:companyId/plugins`
- [ ] Plugin CRUD, install, uninstall, enable, disable, job, tool operations
- [ ] Delegates to PluginBridgeService which calls old factory functions
- [ ] Plugin UI static routes bridged
- [ ] Same response shapes as old server
- [ ] Curl parity tests match
- [ ] Typecheck passes

### US-026: Heartbeat Service
**Description:** As an operator, I need the heartbeat execution engine running in the new server.

**Acceptance Criteria:**
- [ ] `HeartbeatService` wraps old heartbeat logic
- [ ] Scheduler ticks on configured interval at app startup
- [ ] Orphan reaping on startup
- [ ] Queued run resumption on startup
- [ ] Uses `@nestjs/schedule` or setInterval (matching old server)
- [ ] Typecheck passes

### US-027: Workspace Runtime Reconciliation
**Description:** As an operator, I need runtime services reconciled on server start.

**Acceptance Criteria:**
- [ ] Persisted runtime services reconciled on startup (same as old server)
- [ ] Runs during NestJS `onModuleInit` lifecycle
- [ ] Typecheck passes

### US-028: Better Auth Integration
**Description:** As a user, I need authentication working on the new server.

**Acceptance Criteria:**
- [ ] Better Auth handler mounted at `/api/auth/*` in authenticated mode
- [ ] Session resolution available to ActorGuard
- [ ] Board claim flow functional
- [ ] Local trusted mode: implicit local-board principal (no auth required)
- [ ] Unit tests pass
- [ ] Typecheck passes

### US-029: Agent JWT Auth
**Description:** As an agent, I need JWT authentication working on the new server.

**Acceptance Criteria:**
- [ ] ActorGuard verifies agent JWT alongside API key and session
- [ ] Same JWT validation logic as old server
- [ ] Typecheck passes

### US-030: WebSocket Gateway
**Description:** As a UI consumer, I need real-time events from the new server.

**Acceptance Criteria:**
- [ ] `LiveEventsGateway` using `@nestjs/websockets`
- [ ] Company-scoped live events
- [ ] Deployment mode awareness for auth on WS connections
- [ ] Same event shapes as old server
- [ ] Typecheck passes

### US-031: Embedded PostgreSQL Support
**Description:** As a developer running locally, I need the new server to auto-create an embedded database.

**Acceptance Criteria:**
- [ ] When no DATABASE_URL set, falls back to embedded PostgreSQL
- [ ] Can connect to already-running embedded PG instance from old server
- [ ] Migration check on startup
- [ ] Typecheck passes

### US-032: Startup Lifecycle and Shutdown
**Description:** As an operator, I need proper startup sequencing and graceful shutdown.

**Acceptance Criteria:**
- [ ] Startup sequence: DB connect → migrations check → auth init → plugin load → heartbeat start → listen
- [ ] Shutdown: plugin cleanup → heartbeat stop → embedded PG stop
- [ ] Startup banner printed with `server-v2` label
- [ ] NestJS lifecycle hooks used (`onModuleInit`, `onApplicationBootstrap`)
- [ ] Typecheck passes

### US-033: Database Backup Scheduler
**Description:** As an operator, I need periodic database backups from the new server.

**Acceptance Criteria:**
- [ ] Periodic backup when backup config enabled
- [ ] Uses existing `runDatabaseBackup` from `@paperclipai/db`
- [ ] Runs on NestJS lifecycle schedule
- [ ] Typecheck passes

### US-034: Full API Parity Verification
**Description:** As a project maintainer, I need proof that the new server matches the old one.

**Acceptance Criteria:**
- [ ] All endpoints return identical responses to old server
- [ ] Status codes match
- [ ] Error response shapes match
- [ ] Pagination behavior matches
- [ ] Full test suite passes
- [ ] Typecheck passes

## Functional Requirements

- FR-1: Create `server-v2/` NestJS package with clean architecture folder structure
- FR-2: `DatabaseModule` provides Drizzle DB via `DATABASE` injection token using `@paperclipai/db`
- FR-3: `ConfigModule` wraps existing `loadConfig()` with typed config access
- FR-4: `ActorGuard` resolves request actor (board/agent/none) via API key, JWT, or session
- FR-5: `@CurrentActor()` param decorator extracts actor from request
- FR-6: `ZodValidationPipe` validates DTOs globally; `HttpExceptionFilter` returns `{ error: string }`
- FR-7: Each domain module follows pattern: controller → service (injects port) → repository (implements port)
- FR-8: Repository ports use Symbol injection tokens for DI swap in tests
- FR-9: Entity interfaces derived from DB row shapes — no ORM decorators, no base class
- FR-10: All 16 modules migrated with identical route paths and response shapes
- FR-11: Plugin system bridged via `PluginBridgeService` importing old server factory functions
- FR-12: Heartbeat scheduler runs on configured interval with orphan reaping
- FR-13: WebSocket gateway provides company-scoped live events
- FR-14: Better Auth handler mounted for authenticated deployment mode
- FR-15: Embedded PostgreSQL fallback when no DATABASE_URL
- FR-16: Startup lifecycle: DB → migrations → auth → plugins → heartbeat → listen
- FR-17: Graceful shutdown: plugins → heartbeat → embedded PG
- FR-18: `BoardMutationGuard` restricts mutations to board actors
- FR-19: `CompanyMemberGuard` validates company membership for company-scoped routes
- FR-20: Pino HTTP logging interceptor matches old server log format

## Non-Goals

- No changes to existing `server/` package beyond minimal barrel exports for plugin bridge
- No rewrite of plugin system (~11K LOC) — bridged as-is via factory function imports
- No UI changes — UI configured to point at either server
- No new database tables, columns, or migrations
- No Fastify migration — Express is sufficient
- No full DDD (aggregate roots, domain events, value objects) — pragmatic clean arch only
- No GraphQL or gRPC — REST only, matching current API
- No microservice decomposition — single NestJS monolith
- No automated traffic switching or load balancing between old/new servers

## Technical Considerations

### Architecture
- **4-layer clean architecture:** Presentation → Application → Domain → Infrastructure
- **Dependency rule:** core/ has zero imports from outside core/; modules import core/ports only; infrastructure implements ports
- **NestJS DI binds infrastructure → port** in each module definition

### Key Design Decisions
1. **Entities are interfaces, not classes** — zero-dependency domain layer
2. **Repository ports use Symbol injection tokens** — `@Inject(COMPANY_REPO)` enables mock swap
3. **Zod for validation, not class-validator** — consistent with existing codebase
4. **Plugin system bridged, not rewritten** — PluginBridgeService wraps old factory functions
5. **Actor resolution via Guard + Decorator** — ActorGuard replaces Express middleware
6. **Both servers share database** — embedded or external PG, simultaneous connections

### Dependencies
- NestJS core: `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express`
- Existing packages: `@paperclipai/db`, `@paperclipai/shared`, `@paperclipai/adapter-utils`
- Validation: `zod` (existing)
- Logging: `pino`, `pino-http` (existing)
- WebSocket: `@nestjs/websockets`, `@nestjs/platform-ws`
- Scheduling: `@nestjs/schedule`

### Module Complexity Map

| Module | Complexity | Source LOC | Notes |
|--------|-----------|------------|-------|
| health | Simple | 71 | Proof of concept |
| dashboard | Simple | 18 | Aggregation queries |
| sidebar-badges | Simple | 51 | Badge counts |
| goals | Simple | 106 | Standard CRUD |
| activity | Simple | 88 | Paginated list |
| llms | Simple | 85 | Static content |
| companies | Medium | 201 | CRUD + board guard |
| projects | Medium | 290 | Shortname resolution |
| costs | Medium | 334 | Budget calculations |
| secrets | Medium | 165 | Encrypted provider |
| approvals | Medium | 345 | Policy state machine |
| assets | Medium | 340 | Storage abstraction |
| agents | Heavy | 1645+693 | Adapter registry, status machine |
| issues | Heavy | 1449+1530 | Status machine, checkout/wakeup |
| access | Heavy | 2612+8153 | Sub-services, deployment modes |
| plugins | Bridge | 2219 | Delegates to old server factories |

### File Size Policy
- Individual code files must stay under 200 LOC
- Heavy modules (agents, issues, access) must decompose into sub-services
- Access module specifically: InviteService, MembershipService, RoleService, BoardClaimService

## Implementation Phases

### Phase 1: Foundation (US-001 through US-008)
Scaffold, config, database, guards, decorators, pipes, health module, dual server running.

### Phase 2: Simple CRUD Modules (US-009 through US-013)
Dashboard, sidebar-badges, goals, activity, LLMs. Establishes repeatable module pattern.

### Phase 3: Medium CRUD Modules (US-014 through US-019)
Companies, projects, costs, secrets, approvals, assets. More complex business logic.

### Phase 4: Heavy Modules (US-020 through US-023)
Agents, issues, access, CompanyMemberGuard. Most business logic, biggest benefit from clean arch.

### Phase 5: Plugin Bridge + Runtime (US-024 through US-027)
Plugin bridge service, plugin routes, heartbeat, workspace runtime.

### Phase 6: Auth + Realtime + Bootstrap (US-028 through US-034)
Better Auth, agent JWT, WebSocket gateway, embedded PG, startup lifecycle, full parity verification.

**Review gates between each phase** — verify typecheck + parity tests pass before proceeding.

## Success Metrics

- All 16 modules migrated with zero API behavior changes
- `pnpm typecheck` passes across entire monorepo
- Unit tests with mocked repositories achieve >80% coverage per module
- Curl parity tests confirm identical responses on all endpoints
- Both servers run simultaneously without conflicts
- New contributors can understand module structure within 30 minutes
- Individual code files stay under 200 LOC

## Open Questions

1. Should server-v2 eventually replace server entirely, or remain as a parallel option?
2. What is the deprecation timeline for the old Express server once parity is achieved?
3. Should we add E2E tests using Playwright against server-v2, or are curl parity tests sufficient?
4. How should the UI switch between servers — config flag, env var, or automatic detection?
5. Should adapter modules (`packages/adapters/*`) be imported directly or also bridged?
