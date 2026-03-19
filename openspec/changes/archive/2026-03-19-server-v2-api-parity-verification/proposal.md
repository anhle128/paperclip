## Why

Server-v2 (NestJS) is missing ~49 API routes that exist in the old Express server. The agents module alone accounts for 28 missing routes (57% of the gap). Until these gaps are filled and verified against the old server's 61-test suite, v2 cannot replace the old server in production.

## What Changes

- **Implement ~49 missing routes** in server-v2 controllers/services to match old server 1:1
  - Agents: 28 routes (self-identity, config revisions, runtime state, keys, heartbeat runs, live runs, org chart)
  - Issues: 16 routes (labels CRUD, documents CRUD+revisions, comments, approval linkage, read marking)
  - Companies: 3 routes (export, import preview, import)
  - Access: 1 route (invite test-resolution)
  - Plugin UI Static: 1 route (static file serving)
- **Adapt existing 61 test files** from `server/src/__tests__/` to run against server-v2
- **Add contract snapshot tests** for complex endpoints (dashboard, costs aggregations) to verify response shape parity

### Non-Goals

- Rewriting old server logic — v2 routes should delegate to the same `@paperclipai/db` queries
- Changing any existing v2 routes or the 10 new routes unique to v2
- UI changes — this is API-layer only

## Capabilities

### New Capabilities

- `server-v2-missing-agents-routes`: 28 missing agent-related routes — self-identity, config revisions, runtime state, API keys, heartbeat runs, live runs, org chart, scheduler heartbeats
- `server-v2-missing-issues-routes`: 16 missing issue-related routes — labels CRUD, documents CRUD+revisions, comments, approval linkage, heartbeat-context, read marking
- `server-v2-missing-misc-routes`: 4 missing routes across companies (import/export), access (test-resolution), plugin-ui-static
- `server-v2-test-parity`: Adapt old server's 61 test files to verify v2 behavior matches, plus contract snapshot tests

### Modified Capabilities

- `server-v2-heavy-modules`: Adding missing routes to agents and issues controllers (spec-level requirement additions)
- `server-v2-crud-modules`: Adding missing routes to companies controller (import/export)

## Impact

- **Code**: `server-v2/src/modules/agents/`, `server-v2/src/modules/issues/`, `server-v2/src/modules/companies/`, `server-v2/src/modules/access/`, new plugin-ui-static module
- **Tests**: New `server-v2/src/__tests__/` directory with adapted test suite
- **Dependencies**: May need to import services/utilities from old server's `server/src/services/` for complex business logic (heartbeat, workspace runtime, portability)
- **APIs**: 49 new endpoints added to server-v2, all matching old server's contracts exactly
