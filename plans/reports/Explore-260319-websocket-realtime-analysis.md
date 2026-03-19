# WebSocket/Realtime Implementation Analysis (server-v2)

## 1. WebSocket Server Creation

**Framework:** NestJS `@nestjs/websockets` module with `ws` package

**Gateway Implementation:** `LiveEventsGateway` 
- Located: `/server-v2/src/infrastructure/realtime/live-events.gateway.ts`
- Decorator: `@WebSocketGateway({ path: '/api/companies' })`
- Implements: `OnGatewayInit`, `OnGatewayConnection`, `OnGatewayDisconnect`
- Raw `ws` package (not Socket.IO)

**Module Setup:**
- Located: `/server-v2/src/infrastructure/realtime/realtime.module.ts`
- Global scope module
- Dynamically imports `subscribeCompanyLiveEvents` from old server's live-events service
- Provides `LIVE_EVENTS_SUBSCRIBE` token for DI

**Integration:** Imported in `app.module.ts` at the global level

## 2. Connection Lifecycle

### Server-Side (NestJS)
```
WebSocket Upgrade Request
  ↓ [URL parsing] → `/api/companies/{companyId}/events/ws`
  ↓ [Authorization via authorizeUpgrade()]
  ↓ [Valid context?] → Yes: proceed | No: close(1008, 'forbidden')
  ↓ [Subscribe to EventEmitter] → subscribe(companyId, listener)
  ↓ [Setup heartbeat] → 30-second ping/pong
  ↓ [Message forwarding] → receive events → JSON.stringify() → client.send()
  ↓ [Cleanup on disconnect] → unsubscribe()
```

### Client-Side (React UI)
```
Component mount (LiveUpdatesProvider.tsx)
  ↓ [Detect protocol] → ws:// (http) or wss:// (https)
  ↓ [Build URL] → ws://host/api/companies/{companyId}/events/ws
  ↓ [Create WebSocket instance]
  ↓ [onmessage handler] → JSON.parse → handleLiveEvent()
  ↓ [Auto-reconnect] → exponential backoff (1s→15s max), 2s suppress on reconnect
  ↓ [Cleanup on unmount] → socket.close(1000)
```

## 3. Authentication & Authorization

Three deployment modes:

### local_trusted
- No token required
- Returns: `{ companyId, actorType: 'board', actorId: 'board' }`

### authenticated (with Better Auth)
- No bearer token: resolve session from headers
- Check: instance_admin role OR active company membership
- Returns: `{ companyId, actorType: 'board', actorId: userId }`

### authenticated (with agent API key)
- Bearer token in Authorization header or ?token query param
- Hash token → lookup in `agentApiKeys` table
- Validate: key not revoked, companyId matches
- Update: `lastUsedAt` timestamp
- Returns: `{ companyId, actorType: 'agent', actorId: agentId }`

**Token Format:**
- Authorization: `Bearer <token>`
- Query param: `?token=<token>`

**Heartbeat:** 30-second ping/pong (WebSocket keepalive)

## 4. Event Emission & Broadcasting

### Event Service
Located: `/server/src/services/live-events.ts`

**Core Functions:**
- `publishLiveEvent()` → emit to specific company EventEmitter
- `publishGlobalLiveEvent()` → emit to "*" namespace
- `subscribeCompanyLiveEvents()` → listen on company channel → receive events
- Uses Node.js native `EventEmitter` with unlimited listeners

**Event Structure:**
```typescript
interface LiveEvent {
  id: number;                              // auto-incrementing
  companyId: string;                       // company scope
  type: LiveEventType;
  createdAt: string;                       // ISO timestamp
  payload: Record<string, unknown>;        // domain-specific data
}
```

### Broadcasting Flow

1. **Backend Action** (heartbeat.ts, plugins.ts, activity-log.ts, etc.)
   ```
   performAction()
     ↓ [Save to DB]
     ↓ publishLiveEvent({ companyId, type, payload })
     ↓ emitter.emit(companyId, event)
   ```

2. **Gateway Listener** (live-events.gateway.ts)
   ```
   subscribe(companyId, listener)
     ↓ [On EventEmitter 'companyId' event]
     ↓ listener(event)  → checks client.readyState === OPEN
     ↓ client.send(JSON.stringify(event))
   ```

3. **Client Handler** (LiveUpdatesProvider.tsx)
   ```
   socket.onmessage
     ↓ JSON.parse(message.data)
     ↓ handleLiveEvent(queryClient, event)
     ↓ [Invalidate React Query] + [Push toast notification]
   ```

## 5. Broadcast Event Types

**Complete List (from `LIVE_EVENT_TYPES` in constants):**

| Event Type | Source | Payload Example |
|-----------|--------|-----------------|
| `heartbeat.run.queued` | heartbeat.ts | `{ runId, agentId, ...timing }` |
| `heartbeat.run.status` | heartbeat.ts | `{ runId, agentId, status, ...metadata }` |
| `heartbeat.run.event` | heartbeat.ts | `{ runId, agentId, eventType, payload }` |
| `heartbeat.run.log` | heartbeat.ts | `{ runId, agentId, logChunk }` |
| `agent.status` | heartbeat.ts | `{ agentId, status, pauseReason?, ...metadata }` |
| `activity.logged` | activity-log.ts | `{ entityType, entityId, action, actorType, actorId, details }` |
| `plugin.ui.updated` | plugins.ts | `{ pluginId, action: 'installed'|'enabled'|'disabled'|'upgraded'|'uninstalled' }` |
| `plugin.worker.crashed` | *not published yet* | reserved |
| `plugin.worker.restarted` | *not published yet* | reserved |

**Active Publishing Locations:**
- `/server/src/services/heartbeat.ts` - heartbeat/agent/run events
- `/server/src/services/activity-log.ts` - activity.logged events
- `/server/src/routes/plugins.ts` - plugin.ui.updated events

## 6. Client-Side Event Handling

### Query Invalidation Triggers
- **heartbeat.run.queued/status** → invalidate: liveRuns, heartbeats, agents, dashboard, costs, sidebar badges
- **heartbeat.run.event** → no-op (internal events only)
- **heartbeat.run.log** → no-op (streamed separately)
- **agent.status** → invalidate: agents, dashboard, org chart, agent detail
- **activity.logged** → invalidate: activity, dashboard, issues, projects, goals, approvals, costs, access, company
- **plugin.ui.updated** → *no specific handler yet*

### Toast Notifications (Gated)
- **Run Status** → success/failed/timed_out/cancelled (terminal states only)
- **Agent Status** → running/error (state changes)
- **Activity** → issue created/updated/commented (non-self only)
- **Join Requests** → new join request pending

**Cooldown Gate:** Max 3 toasts per 10-second window, 2s suppress on reconnect

## 7. Socket Management

### Ping/Pong (30-second interval)
- Server sends `ping()` every 30s
- Client responds with `pong` event
- Marks client as `alive: true`
- If no pong received after 1 cycle → server calls `terminate()`

### Cleanup
- Unsubscribe from EventEmitter on disconnect
- Remove from client tracking maps
- Clear interval on module destroy

### Error Handling
- Invalid path → close(1008, 'invalid path')
- Auth failure → close(1008, 'forbidden')
- Client-side errors logged (warn level)

## 8. Key Files Reference

| File | Purpose |
|------|---------|
| `/server-v2/src/infrastructure/realtime/live-events.gateway.ts` | NestJS WebSocket gateway, auth, connection lifecycle |
| `/server-v2/src/infrastructure/realtime/realtime.module.ts` | NestJS module definition, DI setup |
| `/server/src/services/live-events.ts` | EventEmitter-based pub/sub service |
| `/server/src/realtime/live-events-ws.ts` | Old server WS handler (reference) |
| `/ui/src/context/LiveUpdatesProvider.tsx` | React client, connection logic, event handling, toast logic |
| `/packages/shared/src/constants.ts` | `LIVE_EVENT_TYPES` enum definition |
| `/packages/shared/src/types/live.ts` | `LiveEvent` interface |

## 9. URL Format

**WebSocket Connection URL:**
```
ws://localhost:3100/api/companies/{companyId}/events/ws
?token={agentApiKey}  # optional for agents

wss://production.example.com/api/companies/{companyId}/events/ws
# session cookie or Bearer header used for auth
```

## 10. Deployment Modes

- **local_trusted** → no auth, always succeeds
- **authenticated** → requires session or API key, DB checks (instance_admin or company member)

## Unresolved Questions
- Plugin worker crash/restart events: currently defined in constants but not published anywhere
- Global events (`publishGlobalLiveEvent()`) are defined but not used; use case unclear
- Rate limiting for publishLiveEvent calls: none currently implemented
- Event history/replay: not supported, events are ephemeral
