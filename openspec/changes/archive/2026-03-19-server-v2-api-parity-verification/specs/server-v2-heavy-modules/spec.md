## MODIFIED Requirements

### Requirement: HEAVY-1 Agents module
The agents module SHALL include all routes from the old server's agents route file, including self-identity, configuration management, runtime state, API keys, lifecycle operations, heartbeat runs, live runs, and org chart endpoints.

#### Scenario: All 28 missing agent routes respond
- **WHEN** any of the 28 previously-missing agent routes is called on server-v2
- **THEN** system returns the same status code and response shape as the old server

#### Scenario: Agent controllers respect 200-line modularization
- **WHEN** the agents module is implemented
- **THEN** routes are split across sub-controllers (agents-config, agents-runtime, agents-heartbeat-runs) with each file under 200 lines

### Requirement: HEAVY-2 Issues module
The issues module SHALL include all routes from the old server's issues route file, including labels CRUD, documents CRUD with revisions, comments, approval linkage, heartbeat context, and read tracking.

#### Scenario: All 16 missing issue routes respond
- **WHEN** any of the 16 previously-missing issue routes is called on server-v2
- **THEN** system returns the same status code and response shape as the old server

#### Scenario: Issue controllers respect 200-line modularization
- **WHEN** the issues module is implemented
- **THEN** new routes are split across sub-controllers (issues-labels, issues-documents, issues-comments) with each file under 200 lines
