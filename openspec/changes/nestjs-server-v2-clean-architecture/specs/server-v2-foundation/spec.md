## server-v2-foundation

### Overview
NestJS project scaffold with clean architecture structure, shared DB integration, config module, and proof-of-concept health endpoint.

### Requirements

**FOUND-1: Project scaffold**
- Given a new `server-v2/` directory in monorepo root
- When `pnpm install` runs
- Then NestJS dependencies resolve and `pnpm build` in server-v2 succeeds
- Package name: `@paperclipai/server-v2`
- Dependencies: `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express`, `rxjs`, `zod`, `pino`, `pino-http`
- Dev dependencies: `@nestjs/cli`, `@nestjs/testing`, `vitest`
- Reuse `tsconfig.base.json` via `extends`

**FOUND-2: Clean architecture folders**
- Given the folder structure from design.md
- When a developer opens server-v2/src/
- Then they find: `core/`, `modules/`, `infrastructure/`, `common/`, `config/`
- Each with appropriate barrel exports (index.ts)

**FOUND-3: Database module**
- Given `@paperclipai/db` provides `createDb()` and Drizzle schema
- When DatabaseModule is imported
- Then it provides a `Db` instance via injection token `DATABASE`
- Connection string resolved from config (same logic as old server)

**FOUND-4: Config module**
- Given existing `server/src/config.ts` logic
- When ConfigModule is imported
- Then it provides typed config values (port, deploymentMode, etc.)
- Reuse or re-export existing `loadConfig()` function

**FOUND-5: Actor guard and decorator**
- Given the auth logic in `server/src/middleware/auth.ts`
- When ActorGuard is applied globally
- Then every request has `actor` resolved (board/agent/none)
- `@CurrentActor()` param decorator extracts actor from request
- Same logic: API key hash lookup, JWT verify, session resolve

**FOUND-6: Health endpoint**
- Given health module wired with database
- When `GET /api/health` is called
- Then returns same JSON shape as old server: `{ status, deploymentMode, deploymentExposure, authReady, bootstrapStatus, features }`

**FOUND-7: Dual server running**
- Given old server on port 3100 and new server on port 3200
- When both are started via `pnpm dev` scripts
- Then both respond independently, sharing same database
- Root `package.json` has `dev:server-v2` script
- `pnpm-workspace.yaml` includes `server-v2`

**FOUND-8: Global pipes and filters**
- Given ZodValidationPipe and HttpExceptionFilter
- When a request has invalid body or service throws
- Then consistent error response format matching old server: `{ error: string }`
- Pino HTTP logging interceptor matches old server log format
