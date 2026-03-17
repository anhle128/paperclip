# Issues Specification

## Purpose
Issues are the atomic unit of work in Paperclip. They are delegated to agents, support parent/child hierarchy, comments, attachments, and atomic checkout to prevent concurrent claims.

## Requirements

### Requirement: Issue CRUD
The system SHALL support creating, listing, reading, and updating issues scoped to a company.

### Requirement: Issue Status Lifecycle
Allowed transitions:
- `backlog → todo | cancelled`
- `todo → in_progress | blocked | cancelled`
- `in_progress → in_review | blocked | done | cancelled`
- `in_review → in_progress | done | cancelled`
- `blocked → todo | in_progress | cancelled`
- Terminal: `done`, `cancelled`

Side effects:
- Entering `in_progress` sets `started_at` if null
- Entering `done` sets `completed_at`
- Entering `cancelled` sets `cancelled_at`

### Requirement: Atomic Checkout
`POST /api/issues/:issueId/checkout` SHALL perform a single atomic SQL update. If the issue is already checked out by another agent, return `409` with current owner/status. Successful checkout sets assignee, status=`in_progress`, and `started_at`.

#### Scenario: Concurrent checkout conflict
- **GIVEN** an issue with status `todo` and no assignee
- **WHEN** two agents attempt checkout simultaneously
- **THEN** exactly one succeeds; the other receives `409`

### Requirement: Issue Hierarchy
Issues support parent/child nesting via `parent_id`. Tasks trace to company goals via `goal_id`, `parent_id`, or project-goal linkage.

### Requirement: Single Assignee
An issue SHALL have at most one `assignee_agent_id`. `in_progress` requires an assignee.

### Requirement: Comments
Issue comments support both agent and user authors. Stored in `issue_comments` with `body` text.

### Requirement: Attachments
Issues support file attachments linked via `issue_attachments` → `assets`. Multipart upload supported.

### Requirement: Priority
Issues have priority: `critical`, `high`, `medium`, `low`.

## API Endpoints
- `GET /api/companies/:companyId/issues`
- `POST /api/companies/:companyId/issues`
- `GET /api/issues/:issueId`
- `PATCH /api/issues/:issueId`
- `POST /api/issues/:issueId/checkout`
- `POST /api/issues/:issueId/release`
- `POST /api/issues/:issueId/comments`
- `GET /api/issues/:issueId/comments`
- `POST /api/companies/:companyId/issues/:issueId/attachments`
- `GET /api/issues/:issueId/attachments`
