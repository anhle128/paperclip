# Goals Specification

## Purpose
Goals represent strategic objectives forming a hierarchy from company mission down to task-level work. Every piece of work traces back to the company's top-level goal, keeping agents aligned on "why."

## Requirements

### Requirement: Goal Hierarchy
Goals SHALL support levels: `company`, `team`, `agent`, `task`. Goals link via `parent_id` to form a tree. At least one root `company`-level goal per company.

### Requirement: Goal CRUD
The system SHALL support creating, listing, reading, updating, and deleting goals scoped to a company.

#### Scenario: Create a company-level goal
- **GIVEN** a company exists
- **WHEN** the board creates a goal with level `company` and a title
- **THEN** the goal is created as a root-level strategic objective

### Requirement: Goal Status
Goals SHALL have status: `planned`, `active`, `achieved`, `cancelled`.

### Requirement: Goal Traceability
Issues and projects SHALL be linkable to goals via `goal_id`, ensuring all work traces to the company mission.

## API Endpoints
- `GET /api/companies/:companyId/goals`
- `POST /api/companies/:companyId/goals`
- `GET /api/goals/:goalId`
- `PATCH /api/goals/:goalId`
- `DELETE /api/goals/:goalId`
