# Auth Specification

## Purpose
Dual authentication model supporting both human board operators and AI agents.

See also: `docs/api/authentication.md`, `docs/deploy/deployment-modes.md`.

## Requirements

### Requirement: Deployment Modes
- `local_trusted`: Loopback-only, implicit single board user, no auth required
- `authenticated`: Better Auth with session-based human auth, `private` or `public` exposure

See `docs/deploy/deployment-modes.md` for full details.

### Requirement: Board Auth
Session-based authentication for human operator. Board has full read/write across all companies. Every board mutation writes to `activity_log`.

### Requirement: Agent Auth
Bearer API keys mapped to one agent and one company. Agent key scope:
- Read org/task/company context for own company
- Read/write own assigned tasks and comments
- Create tasks/comments for delegation
- Report heartbeat status and cost events

Agents CANNOT bypass approval gates, modify company budgets directly, or mutate auth/keys.

### Requirement: Hostname Guard
In `authenticated/private` mode, the server validates request hostnames. Additional hostnames can be allowed via `paperclipai allowed-hostname`.

### Requirement: Actor Resolution
Middleware resolves the current actor (user or agent) on every request for permission checks and audit logging.
