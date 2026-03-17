# Adapters Specification

## Purpose
Adapter modules define how the Paperclip server invokes and manages different agent runtimes. Adapters are pluggable — each maps an adapter type string to a `ServerAdapterModule` implementation.

See also: `docs/adapters/overview.md` and per-adapter docs in `docs/adapters/`.

## Requirements

### Requirement: Adapter Interface
Each adapter SHALL implement:
- `execute()` — invoke the agent
- `testEnvironment()` — validate the runtime is available
- Optional `sessionCodec` — encode/decode persistent session state
- Model lists — available LLM models for the adapter

### Requirement: Adapter Registry
`server/src/adapters/registry.ts` SHALL map adapter type strings to their implementations. The registry is the single source of truth for available adapters.

### Requirement: Built-in Adapters
- `process` — spawn child process, stream stdout/stderr, cancel via SIGTERM→SIGKILL (docs: `docs/adapters/process.md`)
- `http` — outbound HTTP request, 2xx = accepted, optional callback for async completion (docs: `docs/adapters/http.md`)
- `claude_local` — local Claude CLI subprocess (docs: `docs/adapters/claude-local.md`)
- `codex_local` — local Codex CLI subprocess (docs: `docs/adapters/codex-local.md`)
- `gemini_local` — local Gemini agent (docs: `docs/adapters/gemini-local.md`)
- `opencode_local` — local OpenCode agent
- `openclaw_gateway` — SSE streaming with device-key pairing
- `cursor_local` — local Cursor agent
- `pi_local` — local RPC mode with cost tracking

### Requirement: Creating Custom Adapters
The system SHALL document the adapter creation process (docs: `docs/adapters/creating-an-adapter.md`).

### Requirement: Runtime Skill Injection
Agents SHALL be able to learn Paperclip workflows and project context at runtime without retraining, via skills delivered during heartbeat invocation.
