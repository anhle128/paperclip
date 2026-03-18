# Issues Module Migration: Code Exploration Report

Date: 2026-03-17 23:33

## Executive Summary

Explored codebase to understand the old server's issues implementation (Express/1449-line routes file) and the new server-v2 clean architecture pattern (NestJS). Key findings:

1. **Old Implementation:** Express routes + services in `server/src/` with complex SQL queries, filtering logic, and 1500+ lines
2. **New Pattern:** NestJS modules with controller/service/repository ports, dependency injection, and Zod validation
3. **Infrastructure:** Database schema and DTOs already defined; basic Drizzle repository implemented but needs list filtering enhancement
4. **Ready to Build:** Entity, port, basic repository all exist; need to add controller, service, DTO files, and module registration

---

## 1. OLD SERVER IMPLEMENTATION (v1 - Express)

### Route File
**Path:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server/src/routes/issues.ts`
**Size:** 1449 lines

**Key Endpoints:**
- `GET /companies/:companyId/issues` - List with complex filters
- `GET /issues/:id` - Get with relations (ancestors, project, goal, documents)
- `POST /companies/:companyId/issues` - Create
- `PATCH /issues/:id` - Update
- `DELETE /issues/:id` - Delete
- `GET /companies/:companyId/labels` - List labels
- `POST /companies/:companyId/labels` - Create label
- `DELETE /labels/:labelId` - Delete label
- Additional: comments, attachments, documents, checkouts, approvals endpoints

### Service File
**Path:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server/src/services/issues.ts`
**Size:** 1530 lines

**Key Functions:**
- `list()` - Complex filtering with SQL subqueries for user touch tracking, comment stats, unread status
- `getById()` - Fetch with ancestors chain
- `create()` - Create with validation + side effects
- `update()` - Patch with status transition validation
- `delete()` - Soft/hard delete
- `getAncestors()` - Recursive parent chain fetching
- `listLabels()`, `createLabel()`, `deleteLabel()` - Label operations
- Status side effects handler: Sets startedAt, completedAt, cancelledAt based on status

### Database Schema
**Path:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/packages/db/src/schema/issues.ts`

**Core Columns (28 total):**
- Identity: id, companyId, issueNumber, identifier
- Relations: projectId, goalId, parentId
- Content: title, description
- State: status (7 values: backlog, todo, in_progress, in_review, blocked, done, cancelled), priority
- Assignment: assigneeAgentId, assigneeUserId
- Execution: checkoutRunId, executionRunId, executionAgentNameKey, executionLockedAt
- Audit: createdByAgentId, createdByUserId, startedAt, completedAt, cancelledAt, hiddenAt
- Config: requestDepth, billingCode, assigneeAdapterOverrides (JSONB), executionWorkspaceSettings (JSONB)
- Timestamps: createdAt, updatedAt

**Indexes:**
```
issues_company_status_idx (companyId, status)
issues_company_assignee_status_idx (companyId, assigneeAgentId, status)
issues_company_assignee_user_status_idx (companyId, assigneeUserId, status)
issues_company_parent_idx (companyId, parentId)
issues_company_project_idx (companyId, projectId)
issues_identifier_idx (identifier) -- UNIQUE
```

**Related Tables:**
- issue_attachments, issue_comments, issue_documents, issue_read_states, issue_labels, issue_approvals

---

## 2. SERVER-V2 ARCHITECTURE (NestJS Clean Pattern)

### Pattern: Goals Module as Reference

Goals module demonstrates the clean pattern used across server-v2.

**Files:**
- Controller: `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/modules/goals/goals.controller.ts`
- Service: `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/modules/goals/goals.service.ts`
- Module: `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/modules/goals/goals.module.ts`
- DTOs: `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/modules/goals/dto/`
- Entity: `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/core/entities/goal.entity.ts`
- Port: `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/core/ports/goal.repository.ts`
- Repository: `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/infrastructure/database/drizzle-goal.repository.ts`

**Controller Pattern:**
```typescript
@Controller()
export class GoalsController {
  constructor(private readonly goalsService: GoalsService) {}

  @Get('companies/:companyId/goals')
  list(@Param('companyId') companyId: string)

  @Get('goals/:id')
  getById(@Param('id') id: string)

  @Post('companies/:companyId/goals')
  @UseGuards(BoardMutationGuard)
  @UsePipes(new ZodValidationPipe(createGoalSchema))
  create(@Param('companyId') companyId: string, @Body() dto: CreateGoalDto)

  @Patch('goals/:id')
  @UseGuards(BoardMutationGuard)
  @UsePipes(new ZodValidationPipe(updateGoalSchema))
  update(@Param('id') id: string, @Body() dto: UpdateGoalDto)

  @Delete('goals/:id')
  @UseGuards(BoardMutationGuard)
  remove(@Param('id') id: string)
}
```

**Service Pattern:**
```typescript
@Injectable()
export class GoalsService {
  constructor(
    @Inject(GOAL_REPO) private readonly goalRepo: IGoalRepository,
  ) {}

  async list(companyId: string): Promise<Goal[]>
  async getById(id: string): Promise<Goal>
  async create(companyId: string, dto: CreateGoalDto): Promise<Goal>
  async update(id: string, dto: UpdateGoalDto): Promise<Goal>
  async remove(id: string): Promise<Goal>
}
```

**Module Pattern:**
```typescript
@Module({
  controllers: [GoalsController],
  providers: [
    GoalsService,
    { provide: GOAL_REPO, useClass: DrizzleGoalRepository },
  ],
})
export class GoalsModule {}
```

**Complex Module Example (Agents):**
```typescript
@Module({
  imports: [ApprovalsModule, SecretsModule],
  controllers: [AgentsController],
  providers: [
    AgentsService,
    { provide: AGENT_REPO, useClass: DrizzleAgentRepository },
    { provide: COMPANY_REPO, useClass: DrizzleCompanyRepository },
  ],
  exports: [AgentsService],
})
export class AgentsModule {}
```

**Entity Interface:**
```typescript
export interface Goal {
  id: string;
  companyId: string;
  title: string;
  description: string | null;
  level: string;
  status: string;
  parentId: string | null;
  ownerAgentId: string | null;
  createdAt: Date;
  updatedAt: Date;
}
```

**Repository Port:**
```typescript
export const GOAL_REPO = Symbol('GOAL_REPO');

export interface IGoalRepository {
  findByCompany(companyId: string): Promise<Goal[]>;
  findById(id: string): Promise<Goal | null>;
  create(data: Omit<Goal, 'id' | 'createdAt' | 'updatedAt'>): Promise<Goal>;
  update(id: string, data: Partial<Goal>): Promise<Goal | null>;
  delete(id: string): Promise<boolean>;
}
```

**DTO Pattern:**
```typescript
// create-goal.dto.ts
import { z } from 'zod';
import { createGoalSchema } from '@paperclipai/shared';

export { createGoalSchema };
export type CreateGoalDto = z.infer<typeof createGoalSchema>;
```

**Repository Implementation (Basic Pattern):**
```typescript
@Injectable()
export class DrizzleGoalRepository implements IGoalRepository {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  async findByCompany(companyId: string): Promise<Goal[]> {
    return this.db.select().from(goals).where(eq(goals.companyId, companyId));
  }

  async findById(id: string): Promise<Goal | null> {
    return this.db
      .select()
      .from(goals)
      .where(eq(goals.id, id))
      .then((rows) => rows[0] ?? null);
  }

  async create(data: Omit<Goal, 'id' | 'createdAt' | 'updatedAt'>): Promise<Goal> {
    return this.db
      .insert(goals)
      .values(data)
      .returning()
      .then((rows) => rows[0]);
  }

  async update(id: string, data: Partial<Goal>): Promise<Goal | null> {
    return this.db
      .update(goals)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(goals.id, id))
      .returning()
      .then((rows) => rows[0] ?? null);
  }

  async delete(id: string): Promise<boolean> {
    const rows = await this.db
      .delete(goals)
      .where(eq(goals.id, id))
      .returning();
    return rows.length > 0;
  }
}
```

### App Module Registration
**Path:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/app.module.ts`

Current imports include: ConfigModule, DatabaseModule, StorageModule, HealthModule, DashboardModule, SidebarBadgesModule, GoalsModule, ActivityModule, LlmsModule, CompaniesModule, ProjectsModule, CostsModule, SecretsModule, ApprovalsModule, AssetsModule, AgentsModule

**Note:** IssuesModule is NOT yet registered - needs to be added.

---

## 3. SHARED VALIDATION SCHEMAS

**Path:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/packages/shared/src/validators/issue.ts`

```typescript
export const createIssueSchema = z.object({
  projectId: z.string().uuid().optional().nullable(),
  goalId: z.string().uuid().optional().nullable(),
  parentId: z.string().uuid().optional().nullable(),
  title: z.string().min(1),
  description: z.string().optional().nullable(),
  status: z.enum(ISSUE_STATUSES).optional().default("backlog"),
  priority: z.enum(ISSUE_PRIORITIES).optional().default("medium"),
  assigneeAgentId: z.string().uuid().optional().nullable(),
  assigneeUserId: z.string().optional().nullable(),
  requestDepth: z.number().int().nonnegative().optional().default(0),
  billingCode: z.string().optional().nullable(),
  assigneeAdapterOverrides: issueAssigneeAdapterOverridesSchema.optional().nullable(),
  executionWorkspaceSettings: issueExecutionWorkspaceSettingsSchema.optional().nullable(),
  labelIds: z.array(z.string().uuid()).optional(),
});

export const updateIssueSchema = createIssueSchema.partial().extend({
  comment: z.string().min(1).optional(),
  hiddenAt: z.string().datetime().nullable().optional(),
});
```

**Constants:**
- ISSUE_STATUSES: "backlog", "todo", "in_progress", "in_review", "blocked", "done", "cancelled"
- ISSUE_PRIORITIES: "urgent", "high", "medium", "low"

---

## 4. ISSUE INFRASTRUCTURE - ALREADY EXISTS IN SERVER-V2

### Entity
**Path:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/core/entities/issue.entity.ts`

```typescript
export interface Issue {
  id: string;
  companyId: string;
  projectId: string | null;
  goalId: string | null;
  parentId: string | null;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  assigneeAgentId: string | null;
  assigneeUserId: string | null;
  checkoutRunId: string | null;
  executionRunId: string | null;
  executionAgentNameKey: string | null;
  executionLockedAt: Date | null;
  createdByAgentId: string | null;
  createdByUserId: string | null;
  issueNumber: number | null;
  identifier: string | null;
  requestDepth: number;
  billingCode: string | null;
  assigneeAdapterOverrides: Record<string, unknown> | null;
  executionWorkspaceSettings: Record<string, unknown> | null;
  startedAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  hiddenAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
```

### Repository Port
**Path:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/core/ports/issue.repository.ts`

```typescript
export const ISSUE_REPO = Symbol('ISSUE_REPO');

export interface IIssueRepository {
  findByCompany(companyId: string): Promise<Issue[]>;
  findById(id: string): Promise<Issue | null>;
  findByIdentifier?(identifier: string): Promise<Issue | null>;
  create(data: Omit<Issue, 'id' | 'createdAt' | 'updatedAt'>): Promise<Issue>;
  update(id: string, data: Partial<Issue>): Promise<Issue | null>;
  delete(id: string): Promise<boolean>;
}
```

### Drizzle Repository (Basic Implementation)
**Path:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/infrastructure/database/drizzle-issue.repository.ts`

Currently implements: findByCompany (with hiddenAt filter), findById, findByIdentifier, create, update, delete

**Limitation:** findByCompany returns all non-hidden issues; doesn't support advanced filtering (status, assigneeAgentId, assigneeUserId, touchedByUserId, etc.) that old server supports.

---

## 5. DATABASE & EXPORTS

**Database Module Export:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/infrastructure/database/index.ts`

Exports: DatabaseModule, DATABASE token, DrizzleGoalRepository, DrizzleIssueRepository, and others

**Ports Export:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/core/ports/index.ts`

Exports: ISSUE_REPO, IIssueRepository, and other repository ports

---

## 6. KEY DIFFERENCES & IMPLEMENTATION COMPLEXITY

### Simplifications in v2:
1. Decorator-based routing (less boilerplate)
2. Dependency injection via NestJS (@Inject)
3. Validation via Zod schemas (pre-defined in shared)
4. Entity separates from DTO

### Complexity Still Required:
1. **Advanced List Filtering:** status, assigneeAgentId, assigneeUserId, touchedByUserId, unreadForUserId, projectId, parentId, labelId, q
   - Old service builds complex SQL with subqueries for user touch tracking
   - Requires: SQL building in repository or service
   
2. **Status Side Effects:** Auto-set startedAt on "in_progress", completedAt on "done", cancelledAt on "cancelled"
   - Requires: Service logic to intercept updates
   
3. **Relations Loading:** Ancestors (parent chain), labels, project, goal, mentionedProjects, documents
   - Old code loads in separate queries after getById
   - Requires: Enhanced service or separate loader methods
   
4. **Advanced Operations:**
   - Ancestors chain fetching (recursive query)
   - Project mention parsing from description
   - Issue document management (separate table with revisions)
   - Label management endpoints
   - Issue comments and approvals
   - User read state tracking
   - Activity logging on mutations

---

## 7. FILES NEEDED FOR ISSUES MODULE

### New Files to Create:
```
server-v2/src/modules/issues/
├── dto/
│   ├── create-issue.dto.ts
│   ├── update-issue.dto.ts
│   ├── list-issues-query.dto.ts  (optional, for filter validation)
│   └── index.ts
├── issues.controller.ts
├── issues.service.ts
├── issues.module.ts
└── index.ts
```

### Files to Enhance:
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/infrastructure/database/drizzle-issue.repository.ts`
  - Add `list()` method with advanced filtering support
  - Optional: Add helper methods for complex queries (ancestors, label association, etc.)

### Files to Update:
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/app.module.ts`
  - Add IssuesModule to imports
  
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/modules/index.ts`
  - Export IssuesModule

---

## 8. IMPLEMENTATION ROADMAP

### Phase 1: Basic CRUD (MVP)
- Controller with create, getById, update, delete endpoints
- Service delegating to repository
- DTOs wrapping shared schemas
- Module registration
- Basic list without advanced filters

### Phase 2: Enhanced Repository
- Add list with filters to repository port and implementation
- Support filtering by: status, assigneeAgentId, assigneeUserId, projectId, parentId, labelId, q

### Phase 3: Relations & Side Effects
- Load related data (ancestors, project, goal, etc.) in service
- Status side effects (startedAt, completedAt, cancelledAt)
- Activity logging

### Phase 4: Advanced Features
- Label management endpoints
- Issue documents
- Comments
- Checkouts
- Approvals
- Read state tracking

---

## Absolute Paths Summary

### Old Server Implementation
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server/src/routes/issues.ts`
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server/src/services/issues.ts`

### Database & Schemas
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/packages/db/src/schema/issues.ts`
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/packages/shared/src/validators/issue.ts`
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/packages/shared/src/types/issue.ts`

### Server-v2 Infrastructure (Already Exists)
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/core/entities/issue.entity.ts`
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/core/ports/issue.repository.ts`
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/infrastructure/database/drizzle-issue.repository.ts`

### Reference Pattern (Goals Module)
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/modules/goals/goals.controller.ts`
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/modules/goals/goals.service.ts`
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/modules/goals/goals.module.ts`
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/modules/goals/dto/`

### Registration Points
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/app.module.ts`
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/modules/index.ts`
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/infrastructure/database/index.ts`
- `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server-v2/src/core/ports/index.ts`

---

## Unresolved Questions

1. Should list filtering be implemented in the repository layer (via SQL builder) or service layer (post-query filtering)?
2. Should advanced features like documents, comments, approvals be in a separate phase or included in initial Issues module?
3. What's the priority for label management endpoints vs. core CRUD?
4. Should activity logging be handled in the service or via a separate service injection?
5. Are there specific tests for Issues endpoints we should reference from the old server?
