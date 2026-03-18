# Server V2 Foundation Specification

## Purpose
NestJS project scaffold with clean architecture structure, shared DB integration, config module, and proof-of-concept health endpoint. Establishes the base for migrating the Express server to NestJS.

## Requirements

### Requirement: Project Scaffold (FOUND-1)
The system SHALL have a `server-v2/` directory in the monorepo with NestJS dependencies.

#### Scenario: Build succeeds after install
- **GIVEN** a new `server-v2/` directory in monorepo root
- **WHEN** `pnpm install` runs
- **THEN** NestJS dependencies resolve and `pnpm build` in server-v2 succeeds

Package name: `@paperclipai/server-v2`
- Dependencies: `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express`, `rxjs`, `zod`, `pino`, `pino-http`
- Dev dependencies: `@nestjs/cli`, `@nestjs/testing`, `vitest`
- Reuses `tsconfig.base.json` via `extends`

### Requirement: Clean Architecture Folders (FOUND-2)
The system SHALL organize server-v2/src/ into clean architecture layers.

#### Scenario: Developer opens source directory
- **GIVEN** the folder structure from design.md
- **WHEN** a developer opens server-v2/src/
- **THEN** they find: `core/`, `modules/`, `infrastructure/`, `common/`, `config/`
- Each with appropriate barrel exports (index.ts)

### Requirement: Database Module (FOUND-3)
The system SHALL provide a DatabaseModule that integrates with `@paperclipai/db`.

#### Scenario: Database injection
- **GIVEN** `@paperclipai/db` provides `createDb()` and Drizzle schema
- **WHEN** DatabaseModule is imported
- **THEN** it provides a `Db` instance via injection token `DATABASE`
- Connection string resolved from config (same logic as old server)

### Requirement: Config Module (FOUND-4)
The system SHALL provide a ConfigModule with typed config values.

#### Scenario: Config resolution
- **GIVEN** existing `server/src/config.ts` logic
- **WHEN** ConfigModule is imported
- **THEN** it provides typed config values (port, deploymentMode, etc.)
- Reuses or re-exports existing `loadConfig()` function

### Requirement: Actor Guard and Decorator (FOUND-5)
The system SHALL resolve actor identity on every request.

#### Scenario: Actor resolution on request
- **GIVEN** the auth logic in `server/src/middleware/auth.ts`
- **WHEN** ActorGuard is applied globally
- **THEN** every request has `actor` resolved (board/agent/none)
- `@CurrentActor()` param decorator extracts actor from request
- Same logic: API key hash lookup, JWT verify, session resolve

### Requirement: Health Endpoint (FOUND-6)
The system SHALL expose a health check endpoint.

#### Scenario: Health check
- **GIVEN** health module wired with database
- **WHEN** `GET /api/health` is called
- **THEN** returns same JSON shape as old server: `{ status, deploymentMode, deploymentExposure, authReady, bootstrapStatus, features }`

### Requirement: Dual Server Running (FOUND-7)
The system SHALL support running both old and new servers simultaneously.

#### Scenario: Both servers respond independently
- **GIVEN** old server on port 3100 and new server on port 3200
- **WHEN** both are started via `pnpm dev` scripts
- **THEN** both respond independently, sharing same database
- Root `package.json` has `dev:server-v2` script
- `pnpm-workspace.yaml` includes `server-v2`

### Requirement: Global Pipes and Filters (FOUND-8)
The system SHALL provide consistent validation and error handling.

#### Scenario: Invalid request or service error
- **GIVEN** ZodValidationPipe and HttpExceptionFilter
- **WHEN** a request has invalid body or service throws
- **THEN** consistent error response format matching old server: `{ error: string }`
- Pino HTTP logging interceptor matches old server log format
