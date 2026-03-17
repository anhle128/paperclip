# Governance Specification

## Purpose
Human oversight layer ensuring the board maintains full control over AI agent operations.

## Requirements

### Requirement: Board Powers
The board SHALL have unrestricted access at all times:
- Set/modify company budgets
- Pause/resume/terminate any agent
- Full project management access (create, edit, reassign, delete any entity)
- Override any agent decision
- Approve/reject/cancel pending approvals

### Requirement: Activity Audit Log
Every mutating action SHALL be recorded in `activity_log` with actor_type (`agent`, `user`, `system`), action, entity type/id, and details.

### Requirement: Board Mutation Guard
Middleware SHALL enforce that write operations are authorized based on actor type and deployment mode.

### Requirement: Inbox and Read States
The board UI SHALL track issue read states for unread notification semantics.

## API Endpoints
- `GET /api/companies/:companyId/activity`
- `GET /api/companies/:companyId/dashboard`
