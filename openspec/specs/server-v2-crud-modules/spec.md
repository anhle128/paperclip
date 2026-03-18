# Server V2 CRUD Modules Specification

## Purpose
Simple and medium complexity modules migrated to NestJS clean architecture pattern. Establishes the repeatable pattern for all modules.

## Requirements

### Requirement: Companies Module (CRUD-1)
The system SHALL provide a CompaniesController with full CRUD.

#### Scenario: Company CRUD operations
- **GIVEN** CompaniesController at `/api/companies`
- **WHEN** CRUD operations are called
- **THEN** identical responses to old server: list, get, create, update, delete
- Uses ICompanyRepository port -> DrizzleCompanyRepository
- Board actor required for mutations

### Requirement: Goals Module (CRUD-2)
The system SHALL provide a GoalsController with full CRUD.

#### Scenario: Goals CRUD operations
- **GIVEN** GoalsController at `/api/companies/:companyId/goals`
- **WHEN** CRUD operations are called
- **THEN** identical responses: list, get, create, update, delete
- Uses IGoalRepository port

### Requirement: Activity Module (CRUD-3)
The system SHALL provide an ActivityController for activity logs.

#### Scenario: Activity list with filters
- **GIVEN** ActivityController at `/api/companies/:companyId/activity`
- **WHEN** list is called with filters
- **THEN** returns paginated activity log matching old server shape

### Requirement: Dashboard Module (CRUD-4)
The system SHALL provide a DashboardController for aggregated stats.

#### Scenario: Dashboard stats request
- **GIVEN** DashboardController at `/api/dashboard`
- **WHEN** stats are requested
- **THEN** returns same aggregated data shape

### Requirement: Sidebar Badges Module (CRUD-5)
The system SHALL provide a SidebarBadgesController for badge counts.

#### Scenario: Sidebar badge counts
- **GIVEN** SidebarBadgesController at `/api/sidebar-badges`
- **WHEN** called
- **THEN** returns badge counts matching old server

### Requirement: Projects Module (CRUD-6)
The system SHALL provide a ProjectsController with CRUD and shortname resolution.

#### Scenario: Projects CRUD with shortname handling
- **GIVEN** ProjectsController at `/api/companies/:companyId/projects`
- **WHEN** CRUD + shortname resolution operations are called
- **THEN** identical responses including shortname collision handling

### Requirement: Costs Module (CRUD-7)
The system SHALL provide a CostsController for cost queries.

#### Scenario: Cost data queries
- **GIVEN** CostsController at `/api/companies/:companyId/costs`
- **WHEN** cost queries are called
- **THEN** returns cost data with budget calculations matching old server

### Requirement: Secrets Module (CRUD-8)
The system SHALL provide a SecretsController for encrypted secret management.

#### Scenario: Secrets CRUD operations
- **GIVEN** SecretsController at `/api/companies/:companyId/secrets`
- **WHEN** secret CRUD operations are called
- **THEN** uses existing encrypted provider, same response shapes

### Requirement: Approvals Module (CRUD-9)
The system SHALL provide an ApprovalsController for approval workflows.

#### Scenario: Approval operations
- **GIVEN** ApprovalsController at `/api/companies/:companyId/approvals`
- **WHEN** approval operations are called
- **THEN** approval policy logic preserved, same state transitions

### Requirement: Assets Module (CRUD-10)
The system SHALL provide an AssetsController for file management.

#### Scenario: Asset upload/download/list operations
- **GIVEN** AssetsController at `/api/companies/:companyId/assets`
- **WHEN** upload/download/list operations are called
- **THEN** uses IStorageService port -> local disk or S3 provider
- Same multipart handling

### Requirement: LLMs Module (CRUD-11)
The system SHALL provide an LlmsController for LLM metadata endpoints.

#### Scenario: LLM metadata endpoints
- **GIVEN** LlmsController at `/llms.txt` and `/.well-known/`
- **WHEN** endpoints are called
- **THEN** returns same content as old server

## Module Pattern Template

Each module follows:
```
modules/<name>/
├── <name>.module.ts       <- imports DatabaseModule, provides service + repo binding
├── <name>.controller.ts   <- route handlers, @CurrentActor(), @Query/@Body DTOs
├── <name>.service.ts      <- use case logic, injects port via token
└── dto/                   <- Zod schemas for request validation (if needed)
```
