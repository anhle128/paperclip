# Task Completion Checklist

After completing any coding task, run through this checklist:

1. **Type check:** `cd server-v2 && pnpm typecheck` (or `pnpm typecheck` from root for all packages)
2. **Build:** `cd server-v2 && pnpm build` to ensure compilation succeeds
3. **Tests:** `pnpm test:run` to run all vitest tests
4. **Lint:** No dedicated linter configured currently — rely on TypeScript compiler checks
5. **File size:** Ensure no file exceeds 200 lines — modularize if needed
6. **Commit:** Use conventional commit format, no AI references
7. **Do NOT commit:** `.env`, credentials, API keys, `pnpm-lock.yaml`
