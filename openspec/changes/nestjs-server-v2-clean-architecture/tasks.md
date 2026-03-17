## Tasks

### Phase 1: Foundation (spec: server-v2-foundation)

- [ ] **T1.1** Scaffold `server-v2/` package — package.json, tsconfig.json, nest-cli.json, NestJS deps, pnpm-workspace.yaml entry, root `dev:server-v2` script
- [ ] **T1.2** Create folder structure — `core/`, `modules/`, `infrastructure/`, `common/`, `config/` with barrel index.ts files
- [ ] **T1.3** ConfigModule — wrap existing `loadConfig()`, provide typed config via NestJS ConfigService pattern
- [ ] **T1.4** DatabaseModule — Drizzle provider using `createDb()` from `@paperclipai/db`, injection token `DATABASE`
- [ ] **T1.5** Core entities and ports — interfaces for Company, Agent, Issue, Project, Goal, Approval + repository port interfaces with injection tokens
- [ ] **T1.6** Common guards — ActorGuard (port auth.ts logic), BoardMutationGuard, HostnameGuard
- [ ] **T1.7** Common decorators — `@CurrentActor()` param decorator
- [ ] **T1.8** Common pipes/filters — ZodValidationPipe, HttpExceptionFilter, LoggingInterceptor (Pino)
- [ ] **T1.9** Health module — HealthController + HealthService, same response shape as old server
- [ ] **T1.10** `main.ts` bootstrap — app creation, global pipes/guards/filters, listen on port 3200
- [ ] **T1.11** Verify dual running — old server :3100 + new server :3200 both responding, typecheck passes

### Phase 2: Simple CRUD Modules (spec: server-v2-crud-modules)

- [ ] **T2.1** Dashboard module — controller + service + DrizzleDashboardRepository
- [ ] **T2.2** Sidebar-badges module — controller + service + repository
- [ ] **T2.3** Goals module — controller + service + DrizzleGoalRepository + DTOs
- [ ] **T2.4** Activity module — controller + service + DrizzleActivityRepository + filter DTOs
- [ ] **T2.5** LLMs module — controller (static content, minimal logic)
- [ ] **T2.6** Companies module — controller + service + DrizzleCompanyRepository + DTOs
- [ ] **T2.7** Verify all simple modules — typecheck, manual curl parity tests against old server

### Phase 3: Medium Modules (spec: server-v2-crud-modules)

- [ ] **T3.1** Projects module — controller + service + repository + shortname resolution logic
- [ ] **T3.2** Costs module — controller + service + repository + budget calculation logic
- [ ] **T3.3** Secrets module — controller + service + encrypted provider integration
- [ ] **T3.4** Approvals module — controller + service + repository + approval policy logic
- [ ] **T3.5** Assets module — controller + service + IStorageService port + local-disk/S3 providers
- [ ] **T3.6** Verify all medium modules — typecheck, parity tests

### Phase 4: Heavy Modules (spec: server-v2-heavy-modules)

- [ ] **T4.1** Agents module — controller + service + repository + adapter registry bridge + hire/fire/test-env
- [ ] **T4.2** Issues module — controller + service + repository + status machine + checkout/wakeup + file attachments
- [ ] **T4.3** Access module — controller + sub-services (invite, membership, role, board-claim) + DTOs
- [ ] **T4.4** Authz — CompanyMemberGuard reusable guard for company-scoped routes
- [ ] **T4.5** Verify all heavy modules — typecheck, parity tests on critical flows

### Phase 5: Plugin Bridge + Runtime (spec: server-v2-plugin-bridge-and-runtime)

- [ ] **T5.1** Old server barrel exports — add plugin factory function exports to `server/src/services/index.ts`
- [ ] **T5.2** PluginBridgeModule — wraps old plugin factories as NestJS injectables
- [ ] **T5.3** Plugins controller — routes delegating to bridge service, same response shapes
- [ ] **T5.4** Plugin UI static routes — serve plugin UI assets
- [ ] **T5.5** HeartbeatService — wrap old heartbeat with NestJS lifecycle hooks, scheduler
- [ ] **T5.6** Workspace runtime reconciliation on startup

### Phase 6: Auth + Realtime + Bootstrap (spec: server-v2-plugin-bridge-and-runtime)

- [ ] **T6.1** Better Auth integration — handler mount, session resolution, board claim
- [ ] **T6.2** Agent JWT auth — verify in ActorGuard alongside API key and session
- [ ] **T6.3** LiveEventsGateway — WebSocket gateway with company-scoped events
- [ ] **T6.4** Embedded PostgreSQL support — fallback logic in main.ts bootstrap
- [ ] **T6.5** Database backup scheduler — periodic backup on NestJS lifecycle
- [ ] **T6.6** Startup banner + shutdown hooks
- [ ] **T6.7** Full parity testing — all endpoints match old server responses
- [ ] **T6.8** Final typecheck + test suite pass
