# Server V2 Heavy Modules Specification

## Purpose
Complex modules (agents, issues, access) migrated to NestJS. These have the most business logic and benefit most from clean architecture separation.

## Requirements

### Requirement: Agents Module (HEAVY-1)
The system SHALL provide a full AgentsController with complex orchestration.

#### Scenario: Agent operations
- **GIVEN** AgentsController handling `/api/companies/:companyId/agents`
- **WHEN** hire, fire, update, list, get, test-environment, adapter operations are called
- **THEN** identical behavior to old server (1645 LOC route + 693 LOC service)
- AgentsService orchestrates: IAgentRepository, adapter registry, approval checks
- Agent status transitions preserved: pending_approval -> active -> terminated
- Adapter test-environment calls bridged to existing adapter modules

### Requirement: Issues Module (HEAVY-2)
The system SHALL provide a full IssuesController with status machine and attachments.

#### Scenario: Issue operations
- **GIVEN** IssuesController handling `/api/companies/:companyId/issues`
- **WHEN** CRUD, checkout, wakeup, status transitions, file attachment operations are called
- **THEN** identical behavior to old server (1449 LOC route + 1530 LOC service)
- IssuesService handles: status machine, assignment, approval integration, goal fallback
- Checkout/wakeup sub-routes preserved
- Storage integration for file attachments via IStorageService port

### Requirement: Access Module (HEAVY-3)
The system SHALL provide a full AccessController with invite, membership, role, and bootstrap flows.

#### Scenario: Access operations
- **GIVEN** AccessController handling `/api/access`
- **WHEN** invite, membership, role, bootstrap, board-claim operations are called
- **THEN** identical behavior to old server (2612 LOC route + 8153 LOC service)
- Break into sub-services: InviteService, MembershipService, RoleService, BootstrapService
- Deployment mode awareness (local_trusted vs authenticated)
- Board claim flow preserved

### Requirement: Authz Module (HEAVY-4)
The system SHALL provide reusable authorization guards.

#### Scenario: Company resource authorization
- **GIVEN** authorization checks on company-scoped routes
- **WHEN** agent or board actor accesses company resources
- **THEN** company membership / ownership validated same as old server
- Extracted as reusable guard: CompanyMemberGuard

## Decomposition Strategy

The access module (2612 LOC) should be split into sub-services within the module:
```
modules/access/
├── access.module.ts
├── access.controller.ts          <- routes, delegates to sub-services
├── services/
│   ├── invite.service.ts         <- invite CRUD, bootstrap invite
│   ├── membership.service.ts     <- join, leave, role changes
│   ├── role.service.ts           <- instance admin, company roles
│   └── board-claim.service.ts    <- one-time claim flow
└── dto/
```
