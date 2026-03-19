## Why

Server-v2's `RealtimeModule` imports `subscribeCompanyLiveEvents` directly from the old server package (`@paperclipai/server/services/live-events`), creating tight coupling that prevents standalone deployment. Additionally, neither old server nor server-v2 subscribes to global events (channel `"*"`), so `plugin.ui.updated` events never reach WebSocket clients — a pre-existing gap.

## What Changes

- **Create `LiveEventsService`** — injectable NestJS service wrapping the shared EventEmitter, exposing `publish()`, `publishGlobal()`, `subscribeCompany()`, `subscribeGlobal()`
- **Update `RealtimeModule`** — provide `LiveEventsService` instead of raw `LIVE_EVENTS_SUBSCRIBE` factory token
- **Update `LiveEventsGateway`** — inject `LiveEventsService`, subscribe each connection to BOTH company-scoped and global `"*"` events; unsubscribe both on disconnect
- **Deprecate `LIVE_EVENTS_SUBSCRIBE` token** — replaced by service injection

### Non-goals
- Migrating publishing call sites from old server (heartbeat, activity-log, plugins) — those move when their services migrate to NestJS
- Replacing the EventEmitter with an external message bus
- Changing old server code

## Capabilities

### New Capabilities
- `live-events-service`: NestJS injectable service wrapping EventEmitter for publish/subscribe of live events (company-scoped and global)

### Modified Capabilities
- `realtime-events`: Add requirement for global event subscription — WS clients receive instance-wide events (e.g., `plugin.ui.updated`) in addition to company-scoped events

## Impact

- **Code**: `server-v2/src/infrastructure/realtime/` — 3-4 files modified/created
- **APIs**: No REST API changes. WebSocket clients will now receive additional global events they weren't getting before (additive, non-breaking)
- **Dependencies**: No new packages. Still imports from `@paperclipai/server/services/live-events` but through a service abstraction
