# UI Board Specification

## Purpose
React single-page application serving as the board operator interface for managing AI agent companies.

## Requirements

### Requirement: Core Pages
The UI SHALL provide pages for:
- `/` — Dashboard (agent counts, issue counts, spend, pending approvals)
- `/companies` — Company list and create
- `/companies/:id/org` — Org chart and agent status
- `/companies/:id/tasks` — Task list/kanban
- `/companies/:id/agents/:agentId` — Agent detail with run history
- `/companies/:id/costs` — Cost and budget dashboard
- `/companies/:id/approvals` — Pending/history approvals
- `/companies/:id/activity` — Audit/event stream

#### Scenario: Navigate to dashboard
- **WHEN** user opens the root URL
- **THEN** the dashboard page loads with company overview

### Requirement: Company Selector
The UI SHALL provide a global company selector for switching between companies.

### Requirement: Quick Actions
Board SHALL have quick actions: pause/resume agent, create task, approve/reject request.

### Requirement: Real-time Updates
UI SHALL stream agent run output in real time via WebSocket. Conflict toasts on atomic checkout failure. No silent background failures.

### Requirement: Inbox
The UI SHALL include an inbox with unread semantics for tracking issue activity.

### Requirement: Agent Creation Wizard
The UI SHALL provide a guided wizard for creating and configuring new agents.

### Requirement: Mobile Ready
The UI SHALL support mobile layouts for managing businesses on the go.

### Requirement: Onboarding wizard includes project creation step
The onboarding wizard SHALL include a project creation step (Step 3) between the agent step (Step 2) and the task step (Step 4). The wizard flow SHALL be: Company → Agent → Project → Task → Launch (5 steps total).

#### Scenario: Create project during onboarding
- **WHEN** the user completes the agent step and proceeds to Step 3
- **THEN** the wizard displays a project creation form with fields: project name (required), description (optional), and CWD path (optional)

#### Scenario: Submit project in onboarding
- **WHEN** the user fills in a project name and clicks "Next"
- **THEN** the system calls `POST /api/companies/:companyId/projects` with the provided data and status `in_progress`
- **AND** stores the created project ID for use in the task step

#### Scenario: Skip project creation
- **WHEN** the user clicks "Skip" on the project step
- **THEN** the wizard proceeds to the task step (Step 4) without creating a project
- **AND** the task step creates an issue without project linkage

### Requirement: Task step links to created project
The task step (Step 4) SHALL pre-select the project created in Step 3 when creating the first issue.

#### Scenario: Task created with project linkage
- **WHEN** a project was created in Step 3 and the user submits the task step
- **THEN** the issue is created with `projectId` set to the created project's ID

#### Scenario: Task created without project
- **WHEN** the project step was skipped and the user submits the task step
- **THEN** the issue is created without any project linkage (existing behavior)

## Tech Stack
React 19, Vite, TailwindCSS 4, Radix UI, TanStack Query, react-router-dom, Mermaid for diagrams.
