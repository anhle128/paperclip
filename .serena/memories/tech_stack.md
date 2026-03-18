# Tech Stack

## Server-v2 (Active Development)
- **Framework:** NestJS 11 (TypeScript)
- **Runtime:** Node.js 20+ with ESM (`"type": "module"`)
- **ORM:** Drizzle ORM (shared `@paperclipai/db` package)
- **Database:** PostgreSQL (embedded or external)
- **Validation:** Zod schemas (custom ZodValidationPipe)
- **Auth:** Better Auth integration
- **WebSockets:** `@nestjs/websockets` + `ws`
- **Logging:** Pino + pino-http
- **Dev runner:** tsx (for dev), tsc (for build)

## Architecture Pattern (server-v2)
Clean Architecture with ports/adapters:
- `core/entities/` — Domain entities (pure TypeScript interfaces/types)
- `core/ports/` — Repository interfaces (abstract contracts)
- `infrastructure/database/` — Drizzle repository implementations
- `infrastructure/` — Auth, realtime, heartbeat, storage, backup, startup
- `modules/` — NestJS feature modules (controllers + services)
- `common/` — Guards, decorators, pipes, filters, interceptors
- `config/` — Configuration module

## UI
- React 19 + Vite + TailwindCSS 4 + Radix UI + TanStack Query
- shadcn/ui patterns (CVA, clsx, tailwind-merge)

## Package Manager
- pnpm 9.15+ with workspace protocol
