# Projects Specification

## Purpose
Projects group related issues and link to goals. They provide organizational context for work streams within a company.

## Requirements

### Requirement: Project CRUD
The system SHALL support creating, listing, reading, and updating projects scoped to a company.

### Requirement: Project Fields
Projects have: name, description, status (`backlog`, `planned`, `in_progress`, `completed`, `cancelled`), optional goal linkage, optional lead agent, optional target date.

### Requirement: Goal Linkage
Projects MAY link to goals via `goal_id`, connecting work streams to strategic objectives.

### Requirement: Workspace Policy
Projects MAY define execution workspace policies (`workspaceStrategy`) including worktree provisioning and provision commands.

## API Endpoints
- `GET /api/companies/:companyId/projects`
- `POST /api/companies/:companyId/projects`
- `GET /api/projects/:projectId`
- `PATCH /api/projects/:projectId`
