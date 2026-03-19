# PRD: Server-v2 API Parity & Verification

## Introduction

Server-v2 (NestJS) currently implements ~140 of ~190 routes from the old Express server. This PRD covers implementing the remaining ~49 missing routes and adapting the old server's 61-test suite to verify 1:1 behavioral parity. Until these gaps are closed, v2 cannot replace the old server in production.

Both servers share `@paperclipai/db` (Drizzle) and `@paperclipai/shared` types — the migration is API-layer only with no UI changes.

## Goals

- Achieve 1:1 API route parity between old Express server and NestJS server-v2
- Implement all 49 missing routes across agents (28), issues (16), companies (3), access (1), plugin-ui-static (1)
- Adapt all 61 old server test files to run against server-v2 with identical assertions
- Add contract snapshot tests for complex aggregation endpoints (dashboard, costs, org)
- Maintain 200-line file limit via controller/service splitting
- Enable parallel implementation across all modules simultaneously

## User Stories

### Phase 1: Agents Module (28 routes)

#### US-001: Agent Self-Identity Endpoints
**Description:** As an agent, I want to query my own identity and inbox so that I can operate autonomously with self-awareness.

**Acceptance Criteria:**
- [ ] GET `agents/me` returns 200 with authenticated agent profile (via agent JWT)
- [ ] GET `agents/me/inbox-lite` returns 200 with lightweight inbox summary
- [ ] Response shapes match old server exactly
- [ ] Typecheck passes

#### US-002: Agent Configuration Read
**Description:** As a user, I want to view agent configurations and revision history so that I can audit and manage agent settings.

**Acceptance Criteria:**
- [ ] GET `agents/:id/configuration` returns 200 with merged configuration
- [ ] GET `agents/:id/config-revisions` returns 200 with revision history array
- [ ] GET `agents/:id/config-revisions/:revisionId` returns 200 with specific revision
- [ ] GET `companies/:companyId/agent-configurations` returns 200 with all agent configs in company
- [ ] Response shapes match old server exactly
- [ ] Typecheck passes

#### US-003: Agent Configuration Rollback
**Description:** As a user, I want to rollback an agent's configuration to a previous revision so that I can recover from misconfigurations.

**Acceptance Criteria:**
- [ ] POST `agents/:id/config-revisions/:revisionId/rollback` rolls back config and returns 200
- [ ] Rollback creates a new revision entry (audit trail preserved)
- [ ] Response shape matches old server exactly
- [ ] Typecheck passes

#### US-004: Agent Runtime State & Sessions
**Description:** As a user, I want to view and reset agent runtime state so that I can monitor and troubleshoot agent behavior.

**Acceptance Criteria:**
- [ ] GET `agents/:id/runtime-state` returns 200 with session, status, metrics
- [ ] GET `agents/:id/task-sessions` returns 200 with task session records array
- [ ] POST `agents/:id/runtime-state/reset-session` resets session and returns 200
- [ ] Response shapes match old server exactly
- [ ] Typecheck passes

#### US-005: Agent Permission & Instructions Updates
**Description:** As a user, I want to update agent permissions and instruction paths so that I can fine-tune agent access and behavior.

**Acceptance Criteria:**
- [ ] PATCH `agents/:id/permissions` updates permissions and returns 200
- [ ] PATCH `agents/:id/instructions-path` updates instructions path and returns 200
- [ ] Response shapes match old server exactly
- [ ] Typecheck passes

#### US-006: Agent API Key Management
**Description:** As a user, I want to manage agent API keys so that agents can authenticate with external services.

**Acceptance Criteria:**
- [ ] GET `agents/:id/keys` returns 200 with array of API keys
- [ ] POST `agents/:id/keys` creates key and returns 201 with key value
- [ ] DELETE `agents/:id/keys/:keyId` deletes key and returns 200
- [ ] Typecheck passes

#### US-007: Agent Lifecycle Operations
**Description:** As a user, I want to trigger agent wakeup, heartbeat invocation, and Claude login so that I can manage agent lifecycle.

**Acceptance Criteria:**
- [ ] POST `agents/:id/wakeup` triggers wakeup and returns 200
- [ ] POST `agents/:id/heartbeat/invoke` triggers heartbeat run and returns 200
- [ ] POST `agents/:id/claude-login` initiates Claude OAuth flow and returns 200
- [ ] Response shapes match old server exactly
- [ ] Typecheck passes

#### US-008: Heartbeat Run Management
**Description:** As a user, I want to list, view, and cancel heartbeat runs so that I can monitor and control agent execution.

**Acceptance Criteria:**
- [ ] GET `companies/:companyId/heartbeat-runs` returns 200 with paginated run list
- [ ] GET `heartbeat-runs/:runId` returns 200 with full run detail
- [ ] POST `heartbeat-runs/:runId/cancel` cancels run and returns 200
- [ ] GET `heartbeat-runs/:runId/events` returns 200 with run events array
- [ ] GET `heartbeat-runs/:runId/log` returns 200 with run log content
- [ ] Response shapes match old server exactly
- [ ] Typecheck passes

#### US-009: Live Run Tracking
**Description:** As a user, I want to track live and active runs at company and issue level so that I can see what's currently executing.

**Acceptance Criteria:**
- [ ] GET `companies/:companyId/live-runs` returns 200 with currently running heartbeats
- [ ] GET `issues/:issueId/live-runs` returns 200 with live runs for that issue
- [ ] GET `issues/:issueId/active-run` returns 200 with active run or 404 if none
- [ ] Response shapes match old server exactly
- [ ] Typecheck passes

#### US-010: Org Chart & Scheduler State
**Description:** As a user, I want to view the company org chart and scheduler heartbeat state so that I can understand team structure and scheduling.

**Acceptance Criteria:**
- [ ] GET `companies/:companyId/org` returns 200 with hierarchical org chart
- [ ] GET `instance/scheduler-heartbeats` returns 200 with scheduler state for all agents
- [ ] Response shapes match old server exactly
- [ ] Typecheck passes

#### US-011: Agents Controller Modularization
**Description:** As a developer, I want agent routes split across sub-controllers so that each file stays under 200 lines.

**Acceptance Criteria:**
- [ ] `agents-config.controller.ts` — identity, configuration, revisions (US-001 to US-003)
- [ ] `agents-runtime.controller.ts` — runtime state, permissions, keys, lifecycle (US-004 to US-007)
- [ ] `agents-heartbeat-runs.controller.ts` — heartbeat runs, live runs, org, scheduler (US-008 to US-010)
- [ ] Corresponding service files: `agents-config.service.ts`, `agents-runtime.service.ts`, `agents-heartbeat-runs.service.ts`
- [ ] All controllers registered in agents module
- [ ] Each file under 200 lines
- [ ] Typecheck passes

---

### Phase 2: Issues Module (16 routes)

#### US-012: Issue Labels CRUD
**Description:** As a user, I want to create, list, and delete issue labels so that I can categorize and organize issues.

**Acceptance Criteria:**
- [ ] GET `companies/:companyId/labels` returns 200 with labels array
- [ ] POST `companies/:companyId/labels` creates label and returns 201
- [ ] DELETE `labels/:labelId` deletes label and returns 200
- [ ] New `issues-labels.controller.ts` + `issues-labels.service.ts`
- [ ] Typecheck passes

#### US-013: Issue Documents CRUD + Revisions
**Description:** As a user, I want to manage documents attached to issues with revision tracking so that I can maintain documentation history.

**Acceptance Criteria:**
- [ ] GET `issues/:id/documents` returns 200 with document metadata array
- [ ] GET `issues/:id/documents/:key` returns 200 with document content
- [ ] PUT `issues/:id/documents/:key` creates/updates document and returns 200
- [ ] GET `issues/:id/documents/:key/revisions` returns 200 with revision history
- [ ] DELETE `issues/:id/documents/:key` deletes document and returns 200
- [ ] New `issues-documents.controller.ts` + `issues-documents.service.ts`
- [ ] Typecheck passes

#### US-014: Issue Comments
**Description:** As a user, I want to list and create comments on issues so that I can collaborate on issue resolution.

**Acceptance Criteria:**
- [ ] GET `issues/:id/comments` returns 200 with comments array
- [ ] GET `issues/:id/comments/:commentId` returns 200 with comment detail
- [ ] POST `issues/:id/comments` creates comment and returns 201
- [ ] New `issues-comments.controller.ts` + `issues-comments.service.ts`
- [ ] Typecheck passes

#### US-015: Issue-Approval Linkage
**Description:** As a user, I want to link and unlink approvals to issues so that governance workflows are tracked per-issue.

**Acceptance Criteria:**
- [ ] GET `issues/:id/approvals` returns 200 with linked approvals array
- [ ] POST `issues/:id/approvals` links approval and returns 201
- [ ] DELETE `issues/:id/approvals/:approvalId` unlinks and returns 200
- [ ] Added to existing `issues.controller.ts` + `issues.service.ts`
- [ ] Typecheck passes

#### US-016: Issue Heartbeat Context & Read Tracking
**Description:** As a system, I need heartbeat context for issue execution and read tracking for UI state so that agents have execution context and users see read/unread status.

**Acceptance Criteria:**
- [ ] GET `issues/:id/heartbeat-context` returns 200 with execution context data
- [ ] POST `issues/:id/read` marks issue as read for current actor, returns 200
- [ ] Added to existing `issues.controller.ts` + `issues.service.ts`
- [ ] Typecheck passes

---

### Phase 3: Companies, Access & Plugin UI (5 routes)

#### US-017: Company Data Export
**Description:** As a user, I want to export company data so that I can back up or migrate my organization.

**Acceptance Criteria:**
- [ ] POST `companies/:companyId/export` returns 200 with serialized company JSON
- [ ] Export includes all related entities (agents, issues, goals, projects, etc.)
- [ ] Response matches old server output exactly
- [ ] Typecheck passes

#### US-018: Company Data Import (Preview + Execute)
**Description:** As a user, I want to preview and execute company data imports so that I can migrate data safely.

**Acceptance Criteria:**
- [ ] POST `companies/import/preview` returns 200 with entity counts and conflicts
- [ ] POST `companies/import` creates imported company and returns 201
- [ ] New `companies-portability.controller.ts` + `companies-portability.service.ts`
- [ ] Logic extracted from old `server/src/services/company-portability.ts` with identical Drizzle queries
- [ ] Typecheck passes

#### US-019: Invite Test Resolution
**Description:** As a developer, I want to test invite token resolution without accepting the invite so that I can debug invitation flows.

**Acceptance Criteria:**
- [ ] GET `invites/:token/test-resolution` returns 200 with resolved invite details
- [ ] Does NOT accept/consume the invite
- [ ] Added to existing `access.controller.ts`
- [ ] Typecheck passes

#### US-020: Plugin UI Static File Serving
**Description:** As a user, I want plugin UI files served from the server so that installed plugins render their interfaces.

**Acceptance Criteria:**
- [ ] GET `_plugins/:pluginId/ui/*filePath` serves static file with correct MIME type
- [ ] Returns 404 for non-existent files
- [ ] New `plugin-ui-static.controller.ts` + `plugin-ui-static.module.ts`
- [ ] Module registered in app module
- [ ] Typecheck passes

---

### Phase 4: Test Infrastructure

#### US-021: Test Bootstrap & Helpers
**Description:** As a developer, I need a shared test helper that boots NestJS via TestingModule and provides a supertest instance so that all adapted tests have consistent setup.

**Acceptance Criteria:**
- [ ] `server-v2/src/__tests__/` directory created
- [ ] Shared test helper boots NestJS app via `@nestjs/testing` TestingModule
- [ ] Helper provides supertest instance factory
- [ ] Vitest config for server-v2 tests present and working
- [ ] Typecheck passes

---

### Phase 5: Test Adaptation (61 test files)

#### US-022: Agent Test Adaptation
**Description:** As a developer, I want old agent tests running against server-v2 so that I can verify behavioral parity for agent routes.

**Acceptance Criteria:**
- [ ] Adapted tests: `agent-auth-jwt`, `agent-shortname-collision`, `hire-hook`, `invite-accept-gateway-defaults`, `invite-accept-replay`, `invite-expiry`, `invite-join-manager`, `invite-onboarding-text`
- [ ] All assertions pass with same status codes and response shapes
- [ ] Tests use shared NestJS test helper from US-021
- [ ] Typecheck passes

#### US-023: Issue Test Adaptation
**Description:** As a developer, I want old issue tests running against server-v2 so that I can verify behavioral parity for issue routes.

**Acceptance Criteria:**
- [ ] Adapted tests: `issues-checkout-wakeup`, `issues-user-context`, `issue-goal-fallback`, `documents`, `attachment-types`
- [ ] All assertions pass with same status codes and response shapes
- [ ] Typecheck passes

#### US-024: Approval Test Adaptation
**Description:** As a developer, I want old approval tests running against server-v2.

**Acceptance Criteria:**
- [ ] Adapted tests: `approval-routes-idempotency`, `approvals-service`
- [ ] All assertions pass
- [ ] Typecheck passes

#### US-025: Company & Activity Test Adaptation
**Description:** As a developer, I want old company tests running against server-v2.

**Acceptance Criteria:**
- [ ] Adapted tests: `companies-route-path-guard`, `activity-routes`
- [ ] All assertions pass
- [ ] Typecheck passes

#### US-026: Adapter & Service Test Adaptation
**Description:** As a developer, I want old adapter/service tests running against server-v2.

**Acceptance Criteria:**
- [ ] Adapted tests: `adapter-models`, `adapter-session-codecs`, `claude-local-adapter`, `codex-local-adapter`, `cursor-local-adapter`, `gemini-local-adapter`, `opencode-local-adapter`, `openclaw-gateway-adapter`
- [ ] All assertions pass
- [ ] Typecheck passes

#### US-027: Middleware & Guard Test Adaptation
**Description:** As a developer, I want old middleware/guard tests running against server-v2.

**Acceptance Criteria:**
- [ ] Adapted tests: `board-mutation-guard`, `error-handler`, `private-hostname-guard`, `forbidden-tokens`, `log-redaction`, `redaction`
- [ ] All assertions pass
- [ ] Typecheck passes

#### US-028: Remaining Test Adaptation
**Description:** As a developer, I want all remaining old server tests adapted and passing against server-v2.

**Acceptance Criteria:**
- [ ] Adapted tests: `health`, `costs-service`, `budgets-service`, `monthly-spend-service`, `quota-windows-service`, `quota-windows`, `assets`, `secrets`, `dashboard`, `sidebar-badges`, `heartbeat-run-summary`, `heartbeat-workspace-session`, `workspace-runtime`, `execution-workspace-policy`, `ui-branding`, `project-shortname-resolution`, `paperclip-env`, `paperclip-skill-utils`, `plugin-dev-watcher`, `plugin-worker-manager`, `storage-local-provider`, `openclaw-invite-prompt-route`, `codex-local-execute`, `codex-local-skill-injection`, `cursor-local-execute`, `cursor-local-skill-injection`, `gemini-local-execute`
- [ ] All assertions pass
- [ ] Typecheck passes

---

### Phase 6: Contract Snapshot Tests

#### US-029: Dashboard Snapshot Test
**Description:** As a developer, I want a snapshot test for the dashboard endpoint so that response shape regressions are caught automatically.

**Acceptance Criteria:**
- [ ] Snapshot test for GET `companies/:companyId/dashboard` response structure
- [ ] Snapshot matches old server response shape
- [ ] Typecheck passes

#### US-030: Cost Aggregation Snapshot Tests
**Description:** As a developer, I want snapshot tests for cost aggregation endpoints.

**Acceptance Criteria:**
- [ ] Snapshot tests for: by-agent, by-provider, summary, finance-summary endpoints
- [ ] All snapshots match old server response shapes
- [ ] Typecheck passes

#### US-031: Org Chart Snapshot Test
**Description:** As a developer, I want a snapshot test for the org chart endpoint.

**Acceptance Criteria:**
- [ ] Snapshot test for GET `companies/:companyId/org` response structure
- [ ] Snapshot matches old server response shape
- [ ] Typecheck passes

---

### Phase 7: Final Verification

#### US-032: Full Verification Pass
**Description:** As a developer, I want a complete verification pass ensuring no regressions across both servers.

**Acceptance Criteria:**
- [ ] `pnpm typecheck` passes across entire monorepo
- [ ] All server-v2 adapted tests pass
- [ ] All old server tests still pass (no regressions)
- [ ] Manual smoke test: both servers return identical responses for key endpoints

## Functional Requirements

- FR-1: Implement 28 missing agent routes in server-v2 matching old server 1:1
- FR-2: Implement 16 missing issue routes in server-v2 matching old server 1:1
- FR-3: Implement 3 missing company routes (export, import preview, import) matching old server 1:1
- FR-4: Implement 1 missing access route (invite test-resolution)
- FR-5: Implement 1 missing plugin-ui-static route for dynamic file serving
- FR-6: Split agent controllers into sub-controllers: config, runtime, heartbeat-runs (200-line limit)
- FR-7: Split issue additions into sub-controllers: labels, documents, comments (200-line limit)
- FR-8: Extract handler logic from old Express routes into NestJS service classes, keeping Drizzle queries identical
- FR-9: Create shared NestJS test helper with TestingModule bootstrap and supertest instance factory
- FR-10: Adapt all 61 old server test files to run against server-v2 with identical assertions
- FR-11: Add contract snapshot tests for dashboard, cost aggregation, and org chart endpoints
- FR-12: All new endpoints must return same status codes and response shapes as old server
- FR-13: Company import/export must reuse same Drizzle queries from `company-portability.ts`
- FR-14: Plugin UI static must serve files with correct MIME types and return 404 for missing files

## Non-Goals

- Rewriting old server business logic — v2 routes reuse same `@paperclipai/db` queries
- Changing any existing v2 routes or the 10 v2-only routes
- UI changes — this is API-layer only
- Performance optimization of migrated routes
- Running tests against both servers simultaneously (can add later)
- Replacing old server tests — adapted tests coexist until v2 fully replaces old server

## Technical Considerations

- **Shared DB layer:** Both servers use `@paperclipai/db` Drizzle schema — copy queries verbatim from old handlers
- **Service extraction:** Old server has logic inline in route handlers; v2 uses controller → service separation
- **200-line limit:** Complex modules (agents, issues) require sub-controller splitting following existing patterns
- **Test bootstrap:** Old tests use `createApp()` (Express); v2 tests need `Test.createTestingModule()` (NestJS)
- **Plugin UI:** Uses `@Res()` passthrough with `res.sendFile()` since plugin paths are dynamic (not ServeStaticModule)
- **Dependencies:** May need to import services/utilities from old server for complex business logic (heartbeat, workspace runtime, portability)

## Design Considerations

- Follow existing NestJS module patterns in server-v2 (see existing controller splits for issues)
- Reuse existing DTOs and validation pipes where available
- Controller naming: `{module}-{concern}.controller.ts` (e.g., `agents-config.controller.ts`)
- Service naming: `{module}-{concern}.service.ts` matching controller names

## Success Metrics

- 49/49 missing routes implemented and responding with correct status codes
- 61/61 adapted test files passing against server-v2
- 0 regressions in old server test suite
- All snapshot tests matching old server response shapes
- `pnpm typecheck` passing across entire monorepo
- All controller/service files under 200 lines

## Open Questions

- Are there dead-code routes in the old server never called by UI? (would reduce scope if identified)
- Should adapted tests replace old server tests or coexist? (recommend coexist until full cutover)
- Some old tests may have Express-specific mocking that requires rework — scope TBD during adaptation
