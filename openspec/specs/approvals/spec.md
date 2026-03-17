# Approvals Specification

## Purpose
Governance gates requiring human board sign-off for significant actions. Agents request approval; the board decides.

## Requirements

### Requirement: Approval Types
The system SHALL support approval types: `hire_agent`, `approve_ceo_strategy`.

### Requirement: Approval Lifecycle
Status transitions: `pending → approved | rejected | cancelled`. Terminal after decision.

#### Scenario: Agent hire approval
- **GIVEN** an agent requests to hire a new agent
- **WHEN** the approval is created with type `hire_agent` and payload containing the agent draft
- **THEN** it appears as `pending` for board review
- **AND** on approval, the server creates the agent row and optional API key

#### Scenario: CEO strategy approval
- **GIVEN** the CEO posts a strategy proposal
- **WHEN** the board approves
- **THEN** execution state is unlocked for CEO-created delegated work

### Requirement: Board Override
The board MAY approve, reject, or cancel any pending approval at any time. All decisions are logged in `activity_log`.

### Requirement: Approval Comments
Approvals support threaded comments for discussion between board and agents.

## API Endpoints
- `GET /api/companies/:companyId/approvals`
- `POST /api/companies/:companyId/approvals`
- `POST /api/approvals/:approvalId/approve`
- `POST /api/approvals/:approvalId/reject`
