## 1. Create LiveEventsService

- [x] 1.1 Create `live-events.service.ts` in `server-v2/src/infrastructure/realtime/` — injectable service wrapping `publishLiveEvent`, `publishGlobalLiveEvent`, `subscribeCompanyLiveEvents`, `subscribeGlobalLiveEvents` from `@paperclipai/server/services/live-events`
- [x] 1.2 Export `LiveEventsService` from `server-v2/src/infrastructure/realtime/index.ts`

## 2. Update RealtimeModule

- [x] 2.1 Register `LiveEventsService` as a provider in `RealtimeModule`
- [x] 2.2 Update `LIVE_EVENTS_SUBSCRIBE` factory to delegate to `LiveEventsService.subscribeCompany` for backward compatibility
- [x] 2.3 Export `LiveEventsService` from `RealtimeModule`

## 3. Update LiveEventsGateway

- [x] 3.1 Inject `LiveEventsService` into `LiveEventsGateway` constructor
- [x] 3.2 In `handleConnection`, subscribe to both company events (`subscribeCompany`) and global events (`subscribeGlobal`) — both push to same client
- [x] 3.3 Update `cleanupByClient` map to store composite cleanup (unsubscribe both company + global listeners)
- [x] 3.4 Verify `handleDisconnect` calls composite cleanup

## 4. Verify

- [x] 4.1 Run `pnpm typecheck` to confirm no type errors
- [x] 4.2 Run existing tests to confirm no regressions
