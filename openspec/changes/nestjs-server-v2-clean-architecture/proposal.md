## Why

The current Express server (~35K LOC) has routes that directly embed Drizzle queries, services that mix business logic with data access, and no clear boundaries between concerns. This makes it hard for new contributors to understand where code belongs, increases the blast radius of changes, and makes unit testing difficult without full DB setup.

Migrating to NestJS with clean architecture in a separate `server-v2/` package provides:
- **Clear module boundaries** — each domain area is a self-contained NestJS module
- **Dependency inversion** — business logic depends on port interfaces, not Drizzle directly
- **Testability** — use cases can be tested with mock repositories
- **Discoverability** — NestJS conventions (controllers, services, modules) are well-documented and widely understood
- **Scalability** — new contributors can work on isolated modules without understanding the entire codebase

## What Changes

- New monorepo package `server-v2/` with NestJS + clean architecture
- Runs alongside old server (`:3200` vs `:3100`) during migration
- Same API surface — identical routes, request/response shapes
- Reuses `@paperclipai/db` (Drizzle schema + migrations) via repository pattern
- Plugin system bridged as infrastructure adapter (imports old server's factory functions)
- Zod for DTO validation, `@nestjs/platform-express` for HTTP

**Non-goals:**
- No changes to the existing `server/` package — it stays untouched and functional
- No rewrite of the plugin system (~11K LOC) — bridged as-is
- No UI changes — UI points to whichever server via config
- No new database tables or migrations
- No Fastify migration — Express is sufficient for orchestration workloads
- No full DDD (aggregate roots, domain events) — pragmatic clean architecture only

## Capabilities

### New Capabilities

- `server-v2`: NestJS server package with clean architecture, running on separate port, API-compatible with existing server

### Modified Capabilities

- `workspace-config`: pnpm workspace updated to include `server-v2`

## Impact

- **server-v2/**: New package (~all new files)
- **pnpm-workspace.yaml**: Add `server-v2` entry
- **package.json** (root): Add `dev:server-v2` script
- **server/**: Export service factories for plugin bridge (minimal changes, add barrel exports)
