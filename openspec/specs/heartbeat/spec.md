# Heartbeat Specification

## Purpose
The heartbeat mechanism wakes agents to perform work on a schedule or on-demand. It manages scheduling, wakeup requests, run tracking, and persistent session state across invocations.

## Requirements

### Requirement: Heartbeat Invocation
Agents SHALL be invocable via heartbeat with sources: `scheduler`, `manual`, `callback`, `assignment`, `on_demand`, `automation`.

### Requirement: Heartbeat Run Tracking
Each invocation creates a `heartbeat_run` with status: `queued`, `running`, `succeeded`, `failed`, `cancelled`, `timed_out`. Runs track start/finish times, errors, and context snapshots.

### Requirement: Scheduler Rules
Per-agent schedule config includes `enabled`, `intervalSec` (minimum 30), `maxConcurrentRuns` (fixed at 1 for V1). Scheduler MUST skip invocation when agent is paused/terminated, an existing run is active, or hard budget limit is hit.

### Requirement: Agent Runtime State
The system SHALL persist `AgentRuntimeState` for session data across heartbeats, and `AgentTaskSession` for task-specific state. Agents resume the same context instead of restarting from scratch.

### Requirement: Wakeup Requests
The system SHALL support `agent_wakeup_requests` for event-driven agent activation (task assignment, @-mentions).

### Requirement: Context Delivery
- `thin`: send IDs and pointers; agent fetches context via API
- `fat`: include assignments, goal summary, budget snapshot, recent comments

### Requirement: Run Log Storage
Heartbeat run events and logs SHALL be persisted for audit and real-time streaming.

## API Endpoints
- `POST /api/agents/:agentId/heartbeat/invoke`
