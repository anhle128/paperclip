# Project Overview

**Paperclip** — open-source orchestration for AI agent companies.

## Purpose
Node.js server + React UI that orchestrates teams of AI agents to run businesses. Manages companies, org charts, goals, issues (tasks), agents, budgets, governance, and heartbeat-driven execution.

## Monorepo Structure (pnpm workspace)
| Package | Path | Purpose |
|---------|------|---------|
| `@paperclipai/server` | `server/` | Express API (legacy v1) |
| `@paperclipai/server-v2` | `server-v2/` | **NestJS API (clean architecture rewrite)** |
| `@paperclipai/ui` | `ui/` | React 19 + Vite + TailwindCSS 4 + Radix UI |
| `@paperclipai/db` | `packages/db/` | Drizzle ORM schema, migrations, PostgreSQL |
| `@paperclipai/shared` | `packages/shared/` | Shared types/constants |
| `@paperclipai/adapter-utils` | `packages/adapter-utils/` | Base types for agent adapters |
| `@paperclipai/adapter-*` | `packages/adapters/*/` | Per-agent adapters (claude, codex, cursor, etc.) |
| CLI | `cli/` | `paperclipai` CLI tool |

## Active Work
Branch `ralph/nestjs-server-v2-clean-architecture` — rewriting server from Express to NestJS with clean architecture (ports/adapters pattern).

## Key Concepts
- **Deployment modes:** `local_trusted` (no auth) vs `authenticated` (Better Auth)
- **Agents:** AI agents (Claude, Codex, Cursor, etc.) hired into companies, execute work via adapter modules
- **Heartbeat:** Agents send heartbeats to indicate they're alive and working
