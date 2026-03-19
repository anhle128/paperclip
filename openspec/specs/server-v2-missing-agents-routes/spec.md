## ADDED Requirements

### Requirement: Agent self-identity endpoints
The system SHALL provide endpoints for agents to query their own identity and inbox.

#### Scenario: Get current agent identity
- **WHEN** GET `agents/me` is called with valid agent JWT
- **THEN** system returns 200 with the authenticated agent's profile

#### Scenario: Get agent inbox lite
- **WHEN** GET `agents/me/inbox-lite` is called with valid agent JWT
- **THEN** system returns 200 with lightweight inbox summary for the agent

### Requirement: Agent configuration and revision management
The system SHALL provide endpoints for reading agent configuration and managing config revisions.

#### Scenario: Get agent configuration
- **WHEN** GET `agents/:id/configuration` is called
- **THEN** system returns 200 with the agent's current merged configuration

#### Scenario: List config revisions
- **WHEN** GET `agents/:id/config-revisions` is called
- **THEN** system returns 200 with array of config revision history entries

#### Scenario: Get specific config revision
- **WHEN** GET `agents/:id/config-revisions/:revisionId` is called
- **THEN** system returns 200 with the specific revision detail

#### Scenario: Rollback to config revision
- **WHEN** POST `agents/:id/config-revisions/:revisionId/rollback` is called
- **THEN** system rolls back agent config to that revision and returns 200

#### Scenario: List all agent configurations for company
- **WHEN** GET `companies/:companyId/agent-configurations` is called
- **THEN** system returns 200 with all agent configurations in that company

### Requirement: Agent runtime state management
The system SHALL provide endpoints for viewing and resetting agent runtime state.

#### Scenario: Get agent runtime state
- **WHEN** GET `agents/:id/runtime-state` is called
- **THEN** system returns 200 with current runtime state (session, status, metrics)

#### Scenario: Get agent task sessions
- **WHEN** GET `agents/:id/task-sessions` is called
- **THEN** system returns 200 with array of task session records

#### Scenario: Reset agent session
- **WHEN** POST `agents/:id/runtime-state/reset-session` is called with valid body
- **THEN** system resets the agent's session state and returns 200

### Requirement: Agent permission and instruction updates
The system SHALL provide endpoints for updating agent permissions and instructions path.

#### Scenario: Update agent permissions
- **WHEN** PATCH `agents/:id/permissions` is called with valid permissions body
- **THEN** system updates agent permissions and returns 200

#### Scenario: Update agent instructions path
- **WHEN** PATCH `agents/:id/instructions-path` is called with valid body
- **THEN** system updates the agent's instructions file path and returns 200

### Requirement: Agent API key management
The system SHALL provide CRUD endpoints for agent API keys.

#### Scenario: List agent keys
- **WHEN** GET `agents/:id/keys` is called
- **THEN** system returns 200 with array of API keys for the agent

#### Scenario: Create agent key
- **WHEN** POST `agents/:id/keys` is called with valid key creation body
- **THEN** system creates a new API key and returns 201 with the key value

#### Scenario: Delete agent key
- **WHEN** DELETE `agents/:id/keys/:keyId` is called
- **THEN** system deletes the key and returns 200

### Requirement: Agent lifecycle operations
The system SHALL provide endpoints for wakeup, heartbeat invoke, and claude login.

#### Scenario: Wakeup agent
- **WHEN** POST `agents/:id/wakeup` is called with valid wakeup body
- **THEN** system triggers agent wakeup and returns 200

#### Scenario: Invoke agent heartbeat
- **WHEN** POST `agents/:id/heartbeat/invoke` is called
- **THEN** system triggers a heartbeat run for the agent and returns 200

#### Scenario: Claude login
- **WHEN** POST `agents/:id/claude-login` is called
- **THEN** system initiates Claude OAuth login flow and returns 200

### Requirement: Heartbeat run management
The system SHALL provide endpoints for listing, viewing, and cancelling heartbeat runs.

#### Scenario: List company heartbeat runs
- **WHEN** GET `companies/:companyId/heartbeat-runs` is called
- **THEN** system returns 200 with paginated heartbeat run list

#### Scenario: Get heartbeat run detail
- **WHEN** GET `heartbeat-runs/:runId` is called
- **THEN** system returns 200 with full run detail

#### Scenario: Cancel heartbeat run
- **WHEN** POST `heartbeat-runs/:runId/cancel` is called
- **THEN** system cancels the running heartbeat and returns 200

#### Scenario: Get heartbeat run events
- **WHEN** GET `heartbeat-runs/:runId/events` is called
- **THEN** system returns 200 with array of run events

#### Scenario: Get heartbeat run log
- **WHEN** GET `heartbeat-runs/:runId/log` is called
- **THEN** system returns 200 with run log content

### Requirement: Live run tracking
The system SHALL provide endpoints for tracking live/active runs at company and issue level.

#### Scenario: List company live runs
- **WHEN** GET `companies/:companyId/live-runs` is called
- **THEN** system returns 200 with currently running heartbeat runs

#### Scenario: List issue live runs
- **WHEN** GET `issues/:issueId/live-runs` is called
- **THEN** system returns 200 with live runs for that issue

#### Scenario: Get issue active run
- **WHEN** GET `issues/:issueId/active-run` is called
- **THEN** system returns 200 with the currently active run for that issue, or 404

### Requirement: Org chart and scheduler state
The system SHALL provide endpoints for company org chart and scheduler heartbeat state.

#### Scenario: Get company org chart
- **WHEN** GET `companies/:companyId/org` is called
- **THEN** system returns 200 with hierarchical org chart structure

#### Scenario: Get scheduler heartbeats
- **WHEN** GET `instance/scheduler-heartbeats` is called
- **THEN** system returns 200 with current scheduler heartbeat state for all agents
