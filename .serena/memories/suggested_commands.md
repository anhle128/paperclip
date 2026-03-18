# Suggested Commands

## Install & Build
```bash
pnpm install              # Install all workspace deps
pnpm build                # Build all packages
pnpm typecheck            # Type check all packages
```

## Server-v2 Development
```bash
cd server-v2
pnpm dev                  # Run with tsx (no watch)
pnpm dev:watch            # Run with tsx watch mode
pnpm build                # Compile TypeScript
pnpm typecheck            # Type check without emit
```

## Full Dev (API + UI)
```bash
pnpm dev                  # Full dev → http://localhost:3100
pnpm dev:once             # Full dev without file watching
pnpm dev:server           # Server only
pnpm dev:ui               # UI only (Vite dev server)
```

## Testing
```bash
pnpm test:run             # Run all unit tests (vitest)
pnpm vitest run server/src/__tests__/health.test.ts  # Single test file
pnpm test:e2e             # Playwright E2E tests
pnpm test:e2e:headed      # E2E with browser visible
```

## Database
```bash
pnpm db:generate          # Generate Drizzle migration
pnpm db:migrate           # Apply migrations
```

## System Utils (macOS/Darwin)
```bash
git status / git log / git diff   # Git operations
ls / find / grep                  # File operations (BSD variants)
```
