## server-v2-crud-modules

### Overview
Simple and medium complexity modules migrated to NestJS clean architecture pattern. Establishes the repeatable pattern for all modules.

### Requirements

**CRUD-1: Companies module**
- Given CompaniesController at `/api/companies`
- When CRUD operations are called
- Then identical responses to old server: list, get, create, update, delete
- Uses ICompanyRepository port → DrizzleCompanyRepository
- Board actor required for mutations

**CRUD-2: Goals module**
- Given GoalsController at `/api/companies/:companyId/goals`
- When CRUD operations are called
- Then identical responses: list, get, create, update, delete
- Uses IGoalRepository port

**CRUD-3: Activity module**
- Given ActivityController at `/api/companies/:companyId/activity`
- When list is called with filters
- Then returns paginated activity log matching old server shape

**CRUD-4: Dashboard module**
- Given DashboardController at `/api/dashboard`
- When stats are requested
- Then returns same aggregated data shape

**CRUD-5: Sidebar badges module**
- Given SidebarBadgesController at `/api/sidebar-badges`
- When called
- Then returns badge counts matching old server

**CRUD-6: Projects module**
- Given ProjectsController at `/api/companies/:companyId/projects`
- When CRUD + shortname resolution operations are called
- Then identical responses including shortname collision handling

**CRUD-7: Costs module**
- Given CostsController at `/api/companies/:companyId/costs`
- When cost queries are called
- Then returns cost data with budget calculations matching old server

**CRUD-8: Secrets module**
- Given SecretsController at `/api/companies/:companyId/secrets`
- When secret CRUD operations are called
- Then uses existing encrypted provider, same response shapes

**CRUD-9: Approvals module**
- Given ApprovalsController at `/api/companies/:companyId/approvals`
- When approval operations are called
- Then approval policy logic preserved, same state transitions

**CRUD-10: Assets module**
- Given AssetsController at `/api/companies/:companyId/assets`
- When upload/download/list operations are called
- Then uses IStorageService port → local disk or S3 provider
- Same multipart handling

**CRUD-11: LLMs module**
- Given LlmsController at `/llms.txt` and `/.well-known/`
- When endpoints are called
- Then returns same content as old server

### Pattern Template

Each module follows:
```
modules/<name>/
├── <name>.module.ts       ← imports DatabaseModule, provides service + repo binding
├── <name>.controller.ts   ← route handlers, @CurrentActor(), @Query/@Body DTOs
├── <name>.service.ts      ← use case logic, injects port via token
└── dto/                   ← Zod schemas for request validation (if needed)
```
