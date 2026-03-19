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
Real-time events SHALL be scoped to the company context of the subscribing client. Additionally, WebSocket connections SHALL receive instance-wide global events (e.g., `plugin.ui.updated`) broadcast on the `"*"` channel.

#### Scenario: Client receives company-scoped events
- **WHEN** a WebSocket client connects for company `ABC`
- **THEN** the client receives all events published to company `ABC`

#### Scenario: Client receives global events
- **WHEN** a WebSocket client is connected (any company)
- **THEN** the client also receives events published via `publishGlobalLiveEvent()`

#### Scenario: Disconnect cleans up both subscriptions
- **WHEN** a WebSocket client disconnects
- **THEN** both the company-scoped and global event subscriptions are removed
