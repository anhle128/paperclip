## server-v2-heavy-modules

### Overview
Complex modules (agents, issues, access) migrated to NestJS. These have the most business logic and benefit most from clean architecture separation.

### Requirements

**HEAVY-1: Agents module**
- Given AgentsController handling `/api/companies/:companyId/agents`
- When hire, fire, update, list, get, test-environment, adapter operations are called
- Then identical behavior to old server (1645 LOC route + 693 LOC service)
- AgentsService orchestrates: IAgentRepository, adapter registry, approval checks
- Agent status transitions preserved: pending_approval → active → terminated
- Adapter test-environment calls bridged to existing adapter modules

**HEAVY-2: Issues module**
- Given IssuesController handling `/api/companies/:companyId/issues`
- When CRUD, checkout, wakeup, status transitions, file attachment operations are called
- Then identical behavior to old server (1449 LOC route + 1530 LOC service)
- IssuesService handles: status machine, assignment, approval integration, goal fallback
- Checkout/wakeup sub-routes preserved
- Storage integration for file attachments via IStorageService port

**HEAVY-3: Access module**
- Given AccessController handling `/api/access`
- When invite, membership, role, bootstrap, board-claim operations are called
- Then identical behavior to old server (2612 LOC route + 8153 LOC service)
- Break into sub-services: InviteService, MembershipService, RoleService, BootstrapService
- Deployment mode awareness (local_trusted vs authenticated)
- Board claim flow preserved

**HEAVY-4: Authz module**
- Given authorization checks on company-scoped routes
- When agent or board actor accesses company resources
- Then company membership / ownership validated same as old server
- Extracted as reusable guard: CompanyMemberGuard

### Decomposition Strategy

The access module (2612 LOC) should be split into sub-services within the module:
```
modules/access/
├── access.module.ts
├── access.controller.ts          ← routes, delegates to sub-services
├── services/
│   ├── invite.service.ts         ← invite CRUD, bootstrap invite
│   ├── membership.service.ts     ← join, leave, role changes
│   ├── role.service.ts           ← instance admin, company roles
│   └── board-claim.service.ts    ← one-time claim flow
└── dto/
```
