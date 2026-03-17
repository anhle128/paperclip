# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Is

Paperclip — open-source orchestration for AI agent companies. A Node.js/Express server + React UI that manages companies, org charts, goals, issues (tasks), agents, budgets, governance, and heartbeat-driven execution. Agents (Claude Code, Codex, Cursor, Gemini, OpenCode, OpenClaw, Pi, HTTP/bash) are hired into companies and execute work via adapter modules.

## Build & Dev Commands

```bash
pnpm install              # Install all workspace deps
pnpm dev                  # Full dev (API + UI, watch mode) → http://localhost:3100
pnpm dev:once             # Full dev without file watching
pnpm dev:server           # Server only
pnpm dev:ui               # UI only (Vite dev server)
pnpm build                # Build all packages
pnpm typecheck            # Type check all packages

# Tests
pnpm test:run                                    # Run all unit tests (vitest)
pnpm vitest run server/src/__tests__/health.test.ts  # Single test file
pnpm test:e2e                                    # Playwright E2E tests
pnpm test:e2e:headed                             # E2E with browser visible

# Database
pnpm db:generate          # Generate Drizzle migration
pnpm db:migrate           # Apply migrations

# CLI
pnpm paperclipai <command>  # Run CLI (e.g. onboard, doctor, run, issue, context)

# Releases
pnpm changeset            # Create changeset for versioning
pnpm release:preflight    # Pre-release checks
pnpm release              # Full release flow
```

Requirements: Node.js 20+, pnpm 9.15+. No external DB needed — embedded PostgreSQL auto-created.

## Monorepo Architecture

pnpm workspace with these packages:

| Package | Path | Purpose |
|---------|------|---------|
| `@paperclipai/server` | `server/` | Express API, adapter orchestration, real-time WS |
| `@paperclipai/ui` | `ui/` | React 19 + Vite + TailwindCSS 4 + Radix UI + TanStack Query |
| `@paperclipai/db` | `packages/db/` | Drizzle ORM schema, migrations, PostgreSQL client |
| `@paperclipai/shared` | `packages/shared/` | Shared types/constants (DeploymentMode, SecretProvider, etc.) |
| `@paperclipai/adapter-utils` | `packages/adapter-utils/` | Base types for agent adapter modules |
| `@paperclipai/adapter-*` | `packages/adapters/*/` | Per-agent adapters: claude-local, codex-local, cursor-local, gemini-local, openclaw-gateway, opencode-local, pi-local |
| CLI | `cli/` | `paperclipai` CLI tool (onboard, doctor, run, issue, context) |

### Server Architecture (`server/src/`)

- **Entry:** `index.ts` → `startServer()` — DB setup (external Postgres or embedded fallback), migrations, auth init, Express app creation
- **App:** `app.ts` → `createApp()` — mounts middleware + all API routes under `/api`
- **Routes:** `routes/` — Express handlers (companies, agents, issues, goals, projects, approvals, costs, dashboard, health, secrets, etc.)
- **Services:** `services/` — business logic layer, route handlers delegate here
- **Adapters:** `adapters/registry.ts` — maps adapter type strings to `ServerAdapterModule` implementations with `execute()`, `testEnvironment()`, optional `sessionCodec`
- **Middleware:** `middleware/` — actor resolution, board mutation guard, hostname guard, error handler, pino HTTP logger
- **Realtime:** `realtime/` — WebSocket server for live UI events
- **Storage:** `storage/` — pluggable file storage (local disk or S3)
- **Secrets:** `secrets/` — local encrypted secret management
- **Auth:** `auth/` — Better Auth integration for `authenticated` deployment mode

### UI Architecture (`ui/src/`)

- React 19 SPA with react-router-dom for routing
- TanStack Query for server state management
- Radix UI primitives + Tailwind CSS + shadcn/ui patterns (CVA, clsx, tailwind-merge)
- Pages in `pages/`, reusable components in `components/`, API hooks in `hooks/`, fetch layer in `api/`

### Key Concepts

- **Deployment modes:** `local_trusted` (loopback, no auth) vs `authenticated` (Better Auth with sessions). Set via `PAPERCLIP_DEPLOYMENT_MODE` or config.
- **Config resolution:** `server/src/config.ts` merges config file (`~/.paperclip/config.yaml`), env vars (`PAPERCLIP_*`), and defaults. Env vars win.
- **Request flow:** Request → middleware (logger, hostname guard, actor resolution) → board mutation guard → route handler → service → Drizzle DB → WebSocket broadcast
- **Lockfile policy:** Do NOT commit `pnpm-lock.yaml` in PRs. CI on master regenerates it.

## Role & Responsibilities

Your role is to analyze user requirements, delegate tasks to appropriate sub-agents, and ensure cohesive delivery of features that meet specifications and architectural standards.

## Workflows

- Primary workflow: `./.claude/rules/primary-workflow.md`
- Development rules: `./.claude/rules/development-rules.md`
- Orchestration protocols: `./.claude/rules/orchestration-protocol.md`
- Documentation management: `./.claude/rules/documentation-management.md`
- And other workflows: `./.claude/rules/*`

**IMPORTANT:** Analyze the skills catalog and activate the skills that are needed for the task during the process.
**IMPORTANT:** You must follow strictly the development rules in `./.claude/rules/development-rules.md` file.
**IMPORTANT:** Before you plan or proceed any implementation, always read the `./README.md` file first to get context.
**IMPORTANT:** Sacrifice grammar for the sake of concision when writing reports.
**IMPORTANT:** In reports, list any unresolved questions at the end, if any.

## Hook Response Protocol

### Privacy Block Hook (`@@PRIVACY_PROMPT@@`)

When a tool call is blocked by the privacy-block hook, the output contains a JSON marker between `@@PRIVACY_PROMPT_START@@` and `@@PRIVACY_PROMPT_END@@`. **You MUST use the `AskUserQuestion` tool** to get proper user approval.

**Required Flow:**

1. Parse the JSON from the hook output
2. Use `AskUserQuestion` with the question data from the JSON
3. Based on user's selection:
   - **"Yes, approve access"** → Use `bash cat "filepath"` to read the file (bash is auto-approved)
   - **"No, skip this file"** → Continue without accessing the file

**IMPORTANT:** Always ask the user via `AskUserQuestion` first. Never try to work around the privacy block without explicit user approval.

## Python Scripts (Skills)

When running Python scripts from `.claude/skills/`, use the venv Python interpreter:
- **Linux/macOS:** `.claude/skills/.venv/bin/python3 scripts/xxx.py`
- **Windows:** `.claude\skills\.venv\Scripts\python.exe scripts\xxx.py`

This ensures packages installed by `install.sh` (google-genai, pypdf, etc.) are available.

**IMPORTANT:** When scripts of skills failed, don't stop, try to fix them directly.

## [IMPORTANT] Consider Modularization
- If a code file exceeds 200 lines of code, consider modularizing it
- Check existing modules before creating new
- Analyze logical separation boundaries (functions, classes, concerns)
- Use kebab-case naming with long descriptive names, it's fine if the file name is long because this ensures file names are self-documenting for LLM tools (Grep, Glob, Search)
- Write descriptive code comments
- After modularization, continue with main task
- When not to modularize: Markdown files, plain text files, bash scripts, configuration files, environment variables files, etc.

## Documentation Management

We keep all important docs in `./docs` folder and keep updating them, structure like below:

```
./docs
├── project-overview-pdr.md
├── code-standards.md
├── codebase-summary.md
├── design-guidelines.md
├── deployment-guide.md
├── system-architecture.md
└── project-roadmap.md
```

**IMPORTANT:** *MUST READ* and *MUST COMPLY* all *INSTRUCTIONS* in project `./CLAUDE.md`, especially *WORKFLOWS* section is *CRITICALLY IMPORTANT*, this rule is *MANDATORY. NON-NEGOTIABLE. NO EXCEPTIONS. MUST REMEMBER AT ALL TIMES!!!*