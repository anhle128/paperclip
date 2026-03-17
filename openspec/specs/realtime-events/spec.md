# Real-time Events Specification

## Purpose
WebSocket-based live event streaming for real-time UI updates during agent runs and system activity.

## Requirements

### Requirement: Live Event Types
The system SHALL emit events over WebSocket including:
- `heartbeat.run.queued`
- `heartbeat.run.status`
- `heartbeat.run.event`
- `heartbeat.run.log`
- `agent.status`
- `activity.logged`

### Requirement: WebSocket Server
The server SHALL maintain a WebSocket server (`ws` library) that clients subscribe to for company-scoped real-time events.

### Requirement: Run Output Streaming
Run detail pages SHALL stream agent output in real time via WebSocket events.

### Requirement: Company Scoping
Real-time events SHALL be scoped to the company context of the subscribing client.
