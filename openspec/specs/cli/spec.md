# CLI Specification

## Purpose
The `paperclipai` CLI provides setup, diagnostics, and client-side control-plane commands.

See also: `docs/cli/overview.md`, `docs/cli/setup-commands.md`, `docs/cli/control-plane-commands.md`.

## Requirements

### Requirement: Setup Commands
- `paperclipai onboard` — first-time setup, writes config and secrets
- `paperclipai run` — auto-onboard if needed, run doctor, start server
- `paperclipai doctor` — health checks with optional `--repair`
- `paperclipai configure --section <section>` — configure database, secrets, storage

### Requirement: Client Commands
- `paperclipai issue list|create|update` — manage issues from CLI
- `paperclipai dashboard get` — fetch dashboard summary
- `paperclipai context set` — set default API base and company ID

### Requirement: Worktree Management
- `paperclipai worktree init` — create isolated instance for git worktree
- `paperclipai worktree:make <name>` — create git worktree + isolated instance
- `paperclipai worktree env` — print shell exports for worktree instance

### Requirement: Database Management
- `paperclipai db:backup` — one-off database backup
- Automatic backups every 60 min, 30 day retention (configurable)

### Requirement: Hostname Management
- `paperclipai allowed-hostname <hostname>` — allow additional hostnames in authenticated/private mode
