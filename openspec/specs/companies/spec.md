# Companies Specification

## Purpose
Companies are first-order objects in Paperclip. One deployment runs multiple companies with complete data isolation. Every business entity (agents, goals, issues, projects, etc.) is company-scoped.

## Requirements

### Requirement: Company CRUD
The system SHALL support creating, listing, reading, and updating companies.

#### Scenario: Create a new company
- **GIVEN** a board user is authenticated
- **WHEN** they POST to `/api/companies` with a name and optional description
- **THEN** a new company is created with status `active`

#### Scenario: List all companies
- **GIVEN** companies exist in the deployment
- **WHEN** a board user GET `/api/companies`
- **THEN** all companies are returned as a JSON array

### Requirement: Company Status Lifecycle
The system SHALL support company statuses: `active`, `paused`, `archived`.

#### Scenario: Archive a company
- **GIVEN** an active company exists
- **WHEN** the board POSTs to `/api/companies/:companyId/archive`
- **THEN** the company status transitions to `archived`

### Requirement: Company Data Isolation
Every entity (agents, issues, goals, projects, costs, approvals, activity) SHALL be scoped to exactly one company. Cross-company data access SHALL NOT be possible through any API endpoint.

### Requirement: Company Deletion
Company deletion is a dev/debug capability. In `local_trusted` mode it is enabled by default; in `authenticated` mode it is disabled. Controlled via `PAPERCLIP_ENABLE_COMPANY_DELETION` env var.

## API Endpoints
- `GET /api/companies`
- `POST /api/companies`
- `GET /api/companies/:companyId`
- `PATCH /api/companies/:companyId`
- `POST /api/companies/:companyId/archive`
