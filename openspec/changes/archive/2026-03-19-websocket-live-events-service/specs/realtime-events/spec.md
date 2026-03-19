## MODIFIED Requirements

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
