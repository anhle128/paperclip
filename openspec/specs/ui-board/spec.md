# UI Board Specification

## Purpose
React single-page application serving as the board operator interface for managing AI agent companies.

## Requirements

### Requirement: Core Pages
The UI SHALL provide pages for:
- `/` — Dashboard (agent counts, issue counts, spend, pending approvals)
- `/companies` — Company list and create
- `/companies/:id/org` — Org chart and agent status
- `/companies/:id/tasks` — Task list/kanban
- `/companies/:id/agents/:agentId` — Agent detail with run history
- `/companies/:id/costs` — Cost and budget dashboard
- `/companies/:id/approvals` — Pending/history approvals
- `/companies/:id/activity` — Audit/event stream

### Requirement: Company Selector
The UI SHALL provide a global company selector for switching between companies.

### Requirement: Quick Actions
Board SHALL have quick actions: pause/resume agent, create task, approve/reject request.

### Requirement: Real-time Updates
UI SHALL stream agent run output in real time via WebSocket. Conflict toasts on atomic checkout failure. No silent background failures.

### Requirement: Inbox
The UI SHALL include an inbox with unread semantics for tracking issue activity.

### Requirement: Agent Creation Wizard
The UI SHALL provide a guided wizard for creating and configuring new agents.

### Requirement: Mobile Ready
The UI SHALL support mobile layouts for managing businesses on the go.

## Tech Stack
React 19, Vite, TailwindCSS 4, Radix UI, TanStack Query, react-router-dom, Mermaid for diagrams.
