# Server-v2 Codebase Structure

```
server-v2/src/
├── main.ts                          # NestJS bootstrap entry
├── app.module.ts                    # Root module
├── index.ts                         # Package export
├── config/
│   └── config.module.ts             # Configuration module
├── core/                            # Domain layer (framework-agnostic)
│   ├── entities/                    # Domain entities (types/interfaces)
│   │   ├── agent.entity.ts
│   │   ├── company.entity.ts
│   │   ├── issue.entity.ts
│   │   ├── goal.entity.ts
│   │   ├── project.entity.ts
│   │   ├── approval.entity.ts
│   │   ├── asset.entity.ts
│   │   ├── cost.entity.ts
│   │   ├── activity.entity.ts
│   │   ├── invite.entity.ts
│   │   └── join-request.entity.ts
│   └── ports/                       # Repository interfaces (abstract contracts)
│       ├── agent.repository.ts
│       ├── company.repository.ts
│       ├── issue.repository.ts
│       ├── goal.repository.ts
│       ├── project.repository.ts
│       ├── approval.repository.ts
│       ├── access.repository.ts
│       ├── activity.repository.ts
│       ├── asset.repository.ts
│       ├── cost.repository.ts
│       ├── dashboard.repository.ts
│       └── sidebar-badges.repository.ts
├── common/                          # Cross-cutting concerns
│   ├── guards/                      # ActorGuard, BoardMutationGuard, CompanyMemberGuard
│   ├── decorators/                  # @CurrentActor(), @Public()
│   ├── pipes/                       # ZodValidationPipe
│   ├── filters/                     # HttpExceptionFilter
│   ├── interceptors/                # LoggingInterceptor
│   └── types/                       # Actor types
├── infrastructure/                  # External adapters & services
│   ├── database/                    # Drizzle repository implementations
│   ├── auth/                        # Better Auth integration
│   ├── realtime/                    # WebSocket gateway (LiveEventsGateway)
│   ├── heartbeat/                   # Agent heartbeat service
│   ├── storage/                     # File storage (local/S3)
│   ├── startup/                     # Migration + lifecycle services
│   ├── backup/                      # Database backup scheduler
│   └── plugin-bridge/               # Plugin bridge module
└── modules/                         # Feature modules
    ├── agents/                      # Agent CRUD + lifecycle
    ├── companies/                   # Company management
    ├── issues/                      # Task/issue management (3 controllers)
    ├── goals/                       # Goal tracking
    ├── projects/                    # Project management
    ├── approvals/                   # Approval workflows
    ├── access/                      # Access control + membership
    ├── activity/                    # Activity feed
    ├── assets/                      # Asset management
    ├── costs/                       # Cost tracking
    ├── dashboard/                   # Dashboard data
    ├── health/                      # Health check endpoint
    ├── secrets/                     # Secret management
    ├── sidebar-badges/              # UI badge counts
    ├── plugins/                     # Plugin system (4 controllers)
    └── llms/                        # LLM integrations
```
