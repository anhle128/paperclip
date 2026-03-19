## 1. Agents Module — Config & Identity (agents-config.controller.ts + agents.service.ts)

- [x] 1.1 Create `agents-config.controller.ts` with routes: GET `agents/me`, GET `agents/me/inbox-lite`, GET `agents/:id/configuration`, GET `agents/:id/config-revisions`, GET `agents/:id/config-revisions/:revisionId`, POST `agents/:id/config-revisions/:revisionId/rollback`, GET `companies/:companyId/agent-configurations`
- [x] 1.2 Create `agents-config.service.ts` — extract handler logic from `server/src/routes/agents.ts` for config/identity routes
- [x] 1.3 Register controller in agents module, verify typecheck passes

## 2. Agents Module — Runtime & Keys (agents-runtime.controller.ts)

- [x] 2.1 Create `agents-runtime.controller.ts` with routes: GET `agents/:id/runtime-state`, GET `agents/:id/task-sessions`, POST `agents/:id/runtime-state/reset-session`, PATCH `agents/:id/permissions`, PATCH `agents/:id/instructions-path`, GET `agents/:id/keys`, POST `agents/:id/keys`, DELETE `agents/:id/keys/:keyId`, POST `agents/:id/wakeup`, POST `agents/:id/heartbeat/invoke`, POST `agents/:id/claude-login`
- [x] 2.2 Create `agents-runtime.service.ts` — extract handler logic from `server/src/routes/agents.ts` for runtime/keys/lifecycle routes
- [x] 2.3 Register controller in agents module, verify typecheck passes

## 3. Agents Module — Heartbeat Runs & Live Runs (agents-heartbeat-runs.controller.ts)

- [x] 3.1 Create `agents-heartbeat-runs.controller.ts` with routes: GET `companies/:companyId/heartbeat-runs`, GET `companies/:companyId/live-runs`, GET `heartbeat-runs/:runId`, POST `heartbeat-runs/:runId/cancel`, GET `heartbeat-runs/:runId/events`, GET `heartbeat-runs/:runId/log`, GET `issues/:issueId/live-runs`, GET `issues/:issueId/active-run`, GET `companies/:companyId/org`, GET `instance/scheduler-heartbeats`
- [x] 3.2 Create `agents-heartbeat-runs.service.ts` — extract handler logic from `server/src/routes/agents.ts` for heartbeat/live-run/org routes
- [x] 3.3 Register controller in agents module, verify typecheck passes

## 4. Issues Module — Labels (issues-labels.controller.ts)

- [x] 4.1 Create `issues-labels.controller.ts` with routes: GET `companies/:companyId/labels`, POST `companies/:companyId/labels`, DELETE `labels/:labelId`
- [x] 4.2 Create `issues-labels.service.ts` — extract handler logic from `server/src/routes/issues.ts` for label routes
- [x] 4.3 Register controller in issues module, verify typecheck passes

## 5. Issues Module — Documents (issues-documents.controller.ts)

- [x] 5.1 Create `issues-documents.controller.ts` with routes: GET `issues/:id/documents`, GET `issues/:id/documents/:key`, PUT `issues/:id/documents/:key`, GET `issues/:id/documents/:key/revisions`, DELETE `issues/:id/documents/:key`
- [x] 5.2 Create `issues-documents.service.ts` — extract handler logic from `server/src/routes/issues.ts` for document routes
- [x] 5.3 Register controller in issues module, verify typecheck passes

## 6. Issues Module — Comments & Misc (issues-comments.controller.ts + issues.controller.ts updates)

- [x] 6.1 Create `issues-comments.controller.ts` with routes: GET `issues/:id/comments`, GET `issues/:id/comments/:commentId`, POST `issues/:id/comments`
- [x] 6.2 Create `issues-comments.service.ts` — extract handler logic from `server/src/routes/issues.ts` for comment routes
- [x] 6.3 Add to existing `issues.controller.ts`: GET `issues/:id/heartbeat-context`, POST `issues/:id/read`, GET `issues/:id/approvals`, POST `issues/:id/approvals`, DELETE `issues/:id/approvals/:approvalId`
- [x] 6.4 Add corresponding service methods in `issues.service.ts`
- [x] 6.5 Register new controllers in issues module, verify typecheck passes

## 7. Companies Module — Import/Export

- [x] 7.1 Create `companies-portability.controller.ts` with routes: POST `companies/:companyId/export`, POST `companies/import/preview`, POST `companies/import`
- [x] 7.2 Create `companies-portability.service.ts` — extract logic from `server/src/routes/companies.ts` and `server/src/services/company-portability.ts`
- [x] 7.3 Register controller in companies module, verify typecheck passes

## 8. Access Module — Invite Test Resolution

- [x] 8.1 Add GET `invites/:token/test-resolution` to `access.controller.ts`
- [x] 8.2 Add corresponding service method, verify typecheck passes

## 9. Plugin UI Static Module

- [x] 9.1 Create `plugin-ui-static.controller.ts` with route: GET `_plugins/:pluginId/ui/*filePath` serving static files from plugin UI build directories
- [x] 9.2 Create `plugin-ui-static.module.ts` and register in app module
- [x] 9.3 Verify typecheck passes

## 10. Test Infrastructure Setup

- [x] 10.1 Create `server-v2/src/__tests__/` directory with shared test helper (NestJS TestingModule bootstrap, supertest instance factory)
- [x] 10.2 Create vitest config for server-v2 tests if not already present

## 11. Adapt Old Server Tests to Server-v2

- [x] 11.1 Adapt agent-related tests: `agent-auth-jwt`, `agent-shortname-collision`, `hire-hook`, `invite-accept-gateway-defaults`, `invite-accept-replay`, `invite-expiry`, `invite-join-manager`, `invite-onboarding-text`
- [x] 11.2 Adapt issue-related tests: `issues-checkout-wakeup`, `issues-user-context`, `issue-goal-fallback`, `documents`, `attachment-types`
- [x] 11.3 Adapt approval-related tests: `approval-routes-idempotency`, `approvals-service`
- [x] 11.4 Adapt company-related tests: `companies-route-path-guard`, `activity-routes`
- [x] 11.5 Adapt adapter/service tests: `adapter-models`, `adapter-session-codecs`, `claude-local-adapter`, `codex-local-adapter`, `cursor-local-adapter`, `gemini-local-adapter`, `opencode-local-adapter`, `openclaw-gateway-adapter`
- [x] 11.6 Adapt middleware/guard tests: `board-mutation-guard`, `error-handler`, `private-hostname-guard`, `forbidden-tokens`, `log-redaction`, `redaction`
- [x] 11.7 Adapt remaining tests: `health`, `costs-service`, `budgets-service`, `monthly-spend-service`, `quota-windows-service`, `quota-windows`, `assets`, `secrets`, `dashboard`, `sidebar-badges`, `heartbeat-run-summary`, `heartbeat-workspace-session`, `workspace-runtime`, `execution-workspace-policy`, `ui-branding`, `project-shortname-resolution`, `paperclip-env`, `paperclip-skill-utils`, `plugin-dev-watcher`, `plugin-worker-manager`, `storage-local-provider`, `openclaw-invite-prompt-route`, `codex-local-execute`, `codex-local-skill-injection`, `cursor-local-execute`, `cursor-local-skill-injection`, `gemini-local-execute`

## 12. Contract Snapshot Tests

- [x] 12.1 Add snapshot test for GET `companies/:companyId/dashboard` response shape
- [x] 12.2 Add snapshot tests for cost aggregation endpoints (by-agent, by-provider, summary, finance-summary)
- [x] 12.3 Add snapshot test for GET `companies/:companyId/org` response shape

## 13. Verification

- [x] 13.1 Run full typecheck across monorepo: `pnpm typecheck`
- [x] 13.2 Run server-v2 test suite: ensure all adapted tests pass
- [x] 13.3 Run old server test suite: ensure no regressions
- [x] 13.4 Manual smoke test: start both servers, verify key endpoints return identical responses
