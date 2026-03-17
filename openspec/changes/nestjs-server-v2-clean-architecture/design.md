## Architecture

### Layer Diagram

```
┌─────────────────────────────────────────────────────────────┐
│  PRESENTATION (NestJS Controllers, Guards, Pipes)           │
│  - Controllers map HTTP → use case calls                    │
│  - Guards handle auth (ActorGuard replaces actorMiddleware)  │
│  - Pipes validate DTOs via Zod schemas                      │
│  - Interceptors handle logging (Pino)                       │
├─────────────────────────────────────────────────────────────┤
│  APPLICATION (Use Case Services)                            │
│  - One service per module (e.g. CompaniesService)           │
│  - Orchestrates domain logic + repository calls             │
│  - Depends on port interfaces, never on Drizzle directly    │
├─────────────────────────────────────────────────────────────┤
│  DOMAIN (Entities + Ports)                                  │
│  - Entity interfaces matching DB shape (no ORM decorators)  │
│  - Port interfaces (ICompanyRepository, IStorageService)    │
│  - Zero external dependencies                               │
├─────────────────────────────────────────────────────────────┤
│  INFRASTRUCTURE (Implements Ports)                          │
│  - DrizzleXxxRepository implements IXxxRepository           │
│  - Uses @paperclipai/db schema + createDb()                 │
│  - Storage adapters (local disk, S3)                        │
│  - Auth adapter (Better Auth)                               │
│  - Plugin bridge (imports old server factories)             │
└─────────────────────────────────────────────────────────────┘
```

### Dependency Rule

```
core/         → zero imports from outside core/
modules/      → imports core/ports (interfaces only)
infrastructure/ → imports core/ports, implements them
common/       → NestJS utilities, no business logic
```

NestJS DI binds infrastructure → port in each `*.module.ts`:

```typescript
// companies.module.ts
providers: [
  CompaniesService,
  { provide: COMPANY_REPO, useClass: DrizzleCompanyRepository },
]
```

### Key Design Decisions

**1. Entities are interfaces, not classes**
Domain entities are TypeScript interfaces derived from DB row shapes. No ORM decorators, no base Entity class. Keeps domain layer zero-dependency.

**2. Repository ports use injection tokens**
Each port gets a `Symbol` token (e.g. `COMPANY_REPO`). Services inject via `@Inject(COMPANY_REPO)`. This allows swapping Drizzle repos for in-memory mocks in tests.

**3. Zod for validation, not class-validator**
Existing codebase uses Zod. DTOs are Zod schemas with `ZodValidationPipe` applied globally. Avoids class-validator decorator overhead.

**4. Plugin system bridged, not rewritten**
`PluginBridgeService` imports factory functions from `@paperclipai/server`:
- `pluginLoader()`, `pluginLifecycleManager()`, `createPluginWorkerManager()`
- Wraps them in NestJS injectable service
- Old server must add barrel exports for these (minimal change)

**5. Actor resolution via Guard + Decorator**
Express `actorMiddleware` becomes `ActorGuard` (applied globally). Custom `@CurrentActor()` param decorator extracts actor from request. Same auth logic (API keys, JWT, session).

**6. Both servers share embedded PostgreSQL**
`server-v2` reuses config.ts logic. When running simultaneously, both connect to same DB instance (external PG or already-running embedded PG started by old server).

### Module Map

| Module | Route Prefix | Complexity | Express Source |
|--------|-------------|------------|----------------|
| health | `/api/health` | Simple | routes/health.ts (71 LOC) |
| dashboard | `/api/dashboard` | Simple | routes/dashboard.ts (18 LOC) |
| sidebar-badges | `/api/sidebar-badges` | Simple | routes/sidebar-badges.ts (51 LOC) |
| goals | `/api/companies/:id/goals` | Simple | routes/goals.ts (106 LOC) |
| activity | `/api/companies/:id/activity` | Simple | routes/activity.ts (88 LOC) |
| companies | `/api/companies` | Medium | routes/companies.ts (201 LOC) |
| projects | `/api/companies/:id/projects` | Medium | routes/projects.ts (290 LOC) |
| costs | `/api/companies/:id/costs` | Medium | routes/costs.ts (334 LOC) |
| secrets | `/api/companies/:id/secrets` | Medium | routes/secrets.ts (165 LOC) |
| approvals | `/api/companies/:id/approvals` | Medium | routes/approvals.ts (345 LOC) |
| assets | `/api/companies/:id/assets` | Medium | routes/assets.ts (340 LOC) |
| agents | `/api/companies/:id/agents` | Heavy | routes/agents.ts (1645 LOC) |
| issues | `/api/companies/:id/issues` | Heavy | routes/issues.ts (1449 LOC) |
| access | `/api/access` | Heavy | routes/access.ts (2612 LOC) |
| plugins | `/api/companies/:id/plugins` | Bridge | routes/plugins.ts (2219 LOC) |
| llms | `/llms.txt`, `/.well-known/` | Simple | routes/llms.ts (85 LOC) |

### Folder Structure

```
server-v2/src/
├── main.ts
├── app.module.ts
├── core/
│   ├── entities/          (interfaces: company, agent, issue, etc.)
│   └── ports/             (repository + service interfaces)
├── modules/
│   ├── health/            (controller + service + module)
│   ├── companies/         (controller + service + dto/ + module)
│   ├── agents/            (controller + service + dto/ + module)
│   ├── issues/            (controller + service + dto/ + module)
│   ├── projects/          (controller + service + dto/ + module)
│   ├── goals/             (controller + service + dto/ + module)
│   ├── approvals/         (controller + service + dto/ + module)
│   ├── costs/             (controller + service + dto/ + module)
│   ├── secrets/           (controller + service + module)
│   ├── assets/            (controller + service + module)
│   ├── access/            (controller + service + dto/ + module)
│   ├── activity/          (controller + service + module)
│   ├── dashboard/         (controller + service + module)
│   ├── sidebar-badges/    (controller + service + module)
│   ├── llms/              (controller + module)
│   └── plugins/           (controller + bridge-service + module)
├── infrastructure/
│   ├── database/          (drizzle provider + all repositories)
│   ├── storage/           (local-disk + s3 providers)
│   ├── auth/              (better-auth adapter + agent JWT)
│   ├── realtime/          (websocket gateway)
│   └── plugin-bridge/     (legacy plugin system adapter)
├── common/
│   ├── guards/            (actor, board-mutation, hostname)
│   ├── decorators/        (current-actor, public)
│   ├── interceptors/      (logging)
│   ├── filters/           (http-exception)
│   └── pipes/             (zod-validation)
└── config/
    └── config.module.ts   (wraps existing config.ts)
```

### Packages Affected

| Package | Change |
|---------|--------|
| `server-v2/` (new) | Entire new NestJS server |
| `server/` | Add barrel exports for plugin service factories |
| `pnpm-workspace.yaml` | Add `server-v2` |
| Root `package.json` | Add `dev:server-v2` script |
