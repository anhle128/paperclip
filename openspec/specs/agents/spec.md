# Agents Specification

## Purpose
Agents are the AI workforce. Every employee in a Paperclip company is an agent with a role, adapter configuration, reporting structure, and monthly budget. Agents execute work via heartbeat invocations through adapter modules.

## Requirements

### Requirement: Agent CRUD and Lifecycle
The system SHALL support creating, reading, updating, pausing, resuming, and terminating agents.

#### Scenario: Create an agent
- **GIVEN** a company exists
- **WHEN** the board creates an agent with name, role, adapter_type, and adapter_config
- **THEN** the agent is created within that company

#### Scenario: Pause a running agent
- **GIVEN** an agent has status `idle` or `running`
- **WHEN** the board POSTs to `/api/agents/:agentId/pause`
- **THEN** the agent status transitions to `paused` and heartbeats stop

### Requirement: Agent Status State Machine
Allowed transitions:
- `idle → running`, `running → idle`, `running → error`, `error → idle`
- `idle → paused`, `running → paused` (requires cancel flow), `paused → idle`
- `* → terminated` (board only, irreversible)

### Requirement: Org Structure
Agents form a strict tree via `reports_to`. No cycles. Agent and manager must be in the same company. The CEO is the root (reports_to = null).

### Requirement: Adapter Configuration
Each agent has an `adapter_type` and adapter-specific config (jsonb). Paperclip does not prescribe agent identity — the adapter does. Config revisions are tracked for rollback.

### Requirement: Agent API Keys
Agents authenticate via bearer API keys. Plaintext shown once at creation; only hash stored. Keys are scoped to one agent and one company.

### Requirement: Agent Permissions
Agents MAY have permissions like `canCreateAgents` to submit hire requests through the approval system.

## Adapter Types
`claude_local`, `codex_local`, `cursor_local`, `gemini_local`, `openclaw_gateway`, `opencode_local`, `pi_local`, `process`, `http`

## API Endpoints
- `GET /api/companies/:companyId/agents`
- `POST /api/companies/:companyId/agents`
- `GET /api/agents/:agentId`
- `PATCH /api/agents/:agentId`
- `POST /api/agents/:agentId/pause`
- `POST /api/agents/:agentId/resume`
- `POST /api/agents/:agentId/terminate`
- `POST /api/agents/:agentId/keys`
- `POST /api/agents/:agentId/heartbeat/invoke`
