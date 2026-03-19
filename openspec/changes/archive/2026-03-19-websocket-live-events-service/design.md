## Context

Server-v2's `RealtimeModule` uses a factory provider to import `subscribeCompanyLiveEvents` from `@paperclipai/server/services/live-events` and inject it via `LIVE_EVENTS_SUBSCRIBE` token. The gateway only subscribes to company-scoped events. Global events (`"*"` channel) are published by the old server's plugin routes but no WS handler listens for them.

Current flow:
```
Old server services → publishLiveEvent(companyId) → EventEmitter
                    → publishGlobalLiveEvent("*") → EventEmitter (nobody listening on WS)
Gateway → subscribeCompanyLiveEvents(companyId) → client.send()
```

## Goals / Non-Goals

**Goals:**
- Wrap EventEmitter access behind an injectable NestJS service
- Gateway subscribes to both company and global events per connection
- Clean disconnect handling for dual subscriptions

**Non-Goals:**
- Replacing EventEmitter with external bus (Redis, NATS)
- Migrating publishing call sites from old server
- Changing old server code
- Multi-process event distribution

## Decisions

### D1: Service wraps existing EventEmitter functions
**Choice**: `LiveEventsService` imports and delegates to `@paperclipai/server/services/live-events` functions.
**Why over creating a new EventEmitter**: Same in-process emitter means old server publishers and new gateway share state without migration. When old services move to NestJS, they inject `LiveEventsService` instead — no emitter change needed.

### D2: Keep LIVE_EVENTS_SUBSCRIBE token for backward compatibility
**Choice**: `LiveEventsService` is the primary API. `LIVE_EVENTS_SUBSCRIBE` token stays but delegates to the service's `subscribeCompany` method.
**Why**: Any code already injecting the token keeps working. Remove token in a future cleanup pass.

### D3: Gateway subscribes to both company and global channels
**Choice**: `handleConnection` creates two subscriptions — `subscribeCompany(companyId)` and `subscribeGlobal()`. Both push to the same client.
**Why over filtering global events**: Global events are rare (plugin install/uninstall). Sending them to all connected clients is simpler than filtering by company context (plugin events are instance-wide by design).

### D4: File placement
**Choice**: `live-events.service.ts` in `server-v2/src/infrastructure/realtime/` alongside the gateway.
**Why**: Co-located with the gateway and module that uses it. Single responsibility — this service is about the EventEmitter bridge, not business logic.

## Risks / Trade-offs

- **Global events flood**: All WS clients receive all global events regardless of company → Low risk, plugin events are infrequent (install/uninstall actions). UI client already handles unknown event types gracefully.
- **EventEmitter coupling**: Still imports from old server package → Acceptable during migration. The service abstraction makes future decoupling a single-file change.
- **Global event `companyId: "*"`**: Client-side code may not expect `companyId: "*"` in events → UI's `handleLiveEvent` uses event type for TanStack Query invalidation, not companyId. Should be safe but worth verifying.
