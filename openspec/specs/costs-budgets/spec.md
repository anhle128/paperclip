# Costs and Budgets Specification

## Purpose
Token/LLM cost tracking and monthly budget enforcement per agent, project, and company. Prevents runaway spend with hard-stop auto-pause.

## Requirements

### Requirement: Cost Event Ingestion
The system SHALL accept cost events reporting provider, model, input/output tokens, cost in cents, and timestamps. Events attach to agent and company; optionally to issue, project, goal.

#### Scenario: Report a cost event
- **GIVEN** an agent is running work
- **WHEN** it POSTs a cost event with provider, model, tokens, and costCents
- **THEN** the event is recorded and agent's `spentMonthlyCents` is updated

### Requirement: Budget Layers
- Company monthly budget
- Agent monthly budget (`budgetMonthlyCents`)
- Optional project budget

### Requirement: Hard Limit Enforcement
At 100% budget utilization, the system SHALL:
- Set agent status to `paused`
- Block new checkout/invocation for that agent
- Emit high-priority activity event

Board MAY override by raising budget or resuming agent.

### Requirement: Soft Alert
Default soft alert threshold: 80% budget utilization.

### Requirement: Rollups
Cost rollups are read-time aggregate queries (company, agent, project levels).

## API Endpoints
- `POST /api/companies/:companyId/cost-events`
- `GET /api/companies/:companyId/costs/summary`
- `GET /api/companies/:companyId/costs/by-agent`
- `GET /api/companies/:companyId/costs/by-project`
- `PATCH /api/companies/:companyId/budgets`
- `PATCH /api/agents/:agentId/budgets`
