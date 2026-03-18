## Context

Server-v2 (NestJS) was built to replace the old Express server. Currently ~140 of ~190 routes are implemented. The remaining ~49 routes span agents (28), issues (16), companies (3), access (1), and plugin-ui-static (1). Both servers share the same `@paperclipai/db` Drizzle schema and `@paperclipai/shared` types. The old server has 61 vitest test files encoding expected behavior.

## Goals / Non-Goals

**Goals:**
- 1:1 API route parity between old server and server-v2
- Adapted test suite running against server-v2 with same assertions
- Contract snapshot tests for complex aggregation endpoints

**Non-Goals:**
- Rewriting business logic — reuse existing services/queries from old server
- Changing existing v2 routes or the 10 v2-only routes
- UI changes
- Performance optimization of migrated routes

## Decisions

### D1: Copy service logic from old server, adapt to NestJS patterns

**Choice**: Extract handler logic from old Express routes into v2 service classes, keeping Drizzle queries identical.

**Why**: The old server's route handlers contain business logic inline. V2 uses controller → service separation. We copy the query/logic into v2 services, keeping the Drizzle calls identical to guarantee same DB behavior.

**Alternative**: Import old server services directly → rejected because old server doesn't have a clean service layer; logic is in route handlers.

### D2: Split agents controller into sub-controllers to respect 200-line limit

**Choice**: Add new controllers alongside existing `agents.controller.ts`:
- `agents-config.controller.ts` — config revisions, rollback, agent-configurations
- `agents-runtime.controller.ts` — runtime state, task sessions, keys, wakeup, heartbeat invoke, claude-login
- `agents-heartbeat-runs.controller.ts` — heartbeat runs CRUD, live runs, org, scheduler

**Why**: 28 new routes in one controller would exceed 200 lines. Following existing pattern (issues already split into issues.controller, issues-attachment.controller, issues-checkout.controller).

### D3: Split issues controller additions into existing sub-controllers

**Choice**: Add to existing controllers where logical:
- `issues-labels.controller.ts` — new: labels CRUD
- `issues-documents.controller.ts` — new: documents CRUD + revisions
- `issues-comments.controller.ts` — new: comments list/get/create
- `issues.controller.ts` — add: heartbeat-context, read, approval linkage

**Why**: 16 new routes across 4 concerns. Same split pattern as agents.

### D4: Test adaptation strategy — shared test helpers, swap HTTP target

**Choice**: Create `server-v2/src/__tests__/` with adapted copies of old server tests. Use a shared test helper that boots the NestJS app via `@nestjs/testing` and provides supertest instance.

**Why**: Old tests use `createApp()` from Express. V2 tests need `Test.createTestingModule()`. The test assertions (status codes, response shapes) stay identical — only the app bootstrap changes.

**Alternative**: Run tests against both servers simultaneously → too complex for initial verification; can add as Phase 4 later.

### D5: Companies import/export — reuse portability service

**Choice**: The old server's `server/src/services/company-portability.ts` contains the export/import logic. Create a v2 service that wraps the same Drizzle queries.

**Why**: Import/export is complex (multi-table serialization/deserialization). Reusing the same queries ensures identical behavior.

### D6: Plugin UI static — use NestJS ServeStaticModule or raw middleware

**Choice**: Use a dedicated controller with `@Res()` passthrough for `_plugins/:pluginId/ui/*filePath` since it serves files from plugin directories.

**Why**: NestJS ServeStaticModule is for fixed directories; plugin paths are dynamic per-plugin. A raw handler with `res.sendFile()` matches old server behavior.

## Risks / Trade-offs

- **[Risk] Large scope (49 routes)** → Mitigate by implementing module-by-module (agents first as biggest gap), with tests after each module
- **[Risk] Subtle query differences** → Mitigate by copying Drizzle queries verbatim from old handlers
- **[Risk] Old tests may have test-specific mocking** → Mitigate by reviewing each test file before adaptation; some may need rework
- **[Risk] 200-line limit may be tight for complex route handlers** → Mitigate by extracting business logic into service methods, keeping controllers thin

## Open Questions

- Should the adapted tests replace old server tests or coexist? (recommend coexist until v2 fully replaces old server)
- Are there any routes in the old server that are actually dead code / never called by UI? (would reduce scope if identified)
