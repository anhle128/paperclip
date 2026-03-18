# Exploration Report: Old Server Access/Invite Code & Server-v2 Patterns

**Date:** 2026-03-18  
**Context:** Understanding old server access/invite routes and services to plan NestJS migration  
**Work Context:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph`

---

## 1. OLD SERVER ACCESS ROUTES (`server/src/routes/access.ts`)

### Route Endpoints Overview

#### Board Claim Routes
- `GET /board-claim/:token` - Inspect board claim challenge
- `POST /board-claim/:token/claim` - Claim board ownership

#### Skills Routes
- `GET /api/skills/index` - List available skills (paperclip, para-memory-files, paperclip-create-agent)
- `GET /api/skills/:skillName` - Get skill markdown by name

#### Invite Creation & Management
- `POST /companies/:companyId/invites` - Create company invite (validates `createCompanyInviteSchema`)
- `POST /companies/:companyId/openclaw/invite-prompt` - Create OpenClaw-specific invite prompt
- `GET /invites/:token` - Get invite summary (checks expiry, revocation, acceptance)
- `GET /invites/:token/onboarding` - Get full onboarding manifest with connection candidates
- `GET /invites/:token/onboarding.txt` - Get plain text onboarding document
- `GET /invites/:token/test-resolution` - Test webhook URL reachability
- `POST /invites/:token/accept` - Accept invite and create join request
- `POST /invites/:inviteId/revoke` - Revoke an invite

#### Join Request Management
- `GET /companies/:companyId/join-requests` - List join requests (with status/type filtering)
- `POST /join-requests/:joinRequestId/approve` - Approve join request
- `POST /join-requests/:joinRequestId/reject` - Reject join request
- `POST /join-requests/:joinRequestId/claim-api-key` - Claim API key (one-time, agent only)

#### Member & Access Management
- `GET /companies/:companyId/members` - List company members
- `PATCH /companies/:companyId/members/:memberId/permissions` - Update member permissions
- `POST /companies/:companyId/members/:memberId/remove` - Remove member from company
- `GET /admin/users/:userId/company-access` - Get user's company access list (admin)
- `PUT /admin/users/:userId/company-access` - Set user's company access (admin)

### Key Request/Response Shapes

#### Create Company Invite (POST /companies/:companyId/invites)

**Request Body:**
```typescript
{
  allowedJoinTypes: "both" | "human" | "agent",
  defaultsPayload?: Record<string, unknown> | null,
  agentMessage?: string (max 4000) | null
}
```

**Response (201):**
```typescript
{
  id, companyId, inviteType: "company_join",
  allowedJoinTypes, expiresAt (10 min TTL),
  invitedByUserId, revokedAt, acceptedAt,
  createdAt, updatedAt,
  token: string, // Plaintext only in response
  inviteUrl: "/invite/{token}",
  onboardingTextPath, onboardingTextUrl,
  inviteMessage: string | null
}
```

#### Accept Invite (POST /invites/:token/accept)

**Request Body:**
```typescript
{
  requestType: "human" | "agent",
  agentName?: string (1-120),
  adapterType?: AGENT_ADAPTER_TYPES,
  capabilities?: string (max 4000),
  agentDefaultsPayload?: Record<string, unknown>,
  // OpenClaw compatibility fields:
  responsesWebhookUrl?, responsesWebhookMethod?,
  responsesWebhookHeaders?, paperclipApiUrl?,
  webhookAuthHeader?
}
```

**Response (202):**
```typescript
// Agent join response includes:
{
  id, inviteId, companyId, requestType: "agent",
  status: "pending_approval", requestIp,
  agentName, adapterType, capabilities,
  agentDefaultsPayload (normalized),
  claimSecretHash, claimSecretExpiresAt,
  createdAgentId, createdAt, updatedAt,
  claimSecret: string, // Plaintext only in response
  claimApiKeyPath: "/api/join-requests/{id}/claim-api-key",
  onboarding: { ...manifest... },
  diagnostics: JoinDiagnostic[]
}

// Human join response:
{
  id, inviteId, companyId, requestType: "human",
  status: "pending_approval", requestIp,
  requestingUserId, requestEmailSnapshot,
  createdAt, updatedAt
}

// Bootstrap accept response:
{
  inviteId, inviteType: "bootstrap_ceo",
  bootstrapAccepted: true, userId
}
```

---

## 2. OLD SERVER ACCESS SERVICE (`server/src/services/access.ts`)

### Methods Summary

**Membership & Permissions:**
- `getMembership(companyId, principalType, principalId)` → Membership | null
- `hasPermission(companyId, principalType, principalId, permissionKey)` → boolean
- `canUser(companyId, userId, permissionKey)` → boolean
- `listMembers(companyId)` → Membership[]
- `setMemberPermissions(companyId, memberId, grants[], grantedByUserId)` → Membership | null
- `ensureMembership(companyId, principalType, principalId, membershipRole, status)` → Membership
- `setPrincipalGrants(companyId, principalType, principalId, grants[], grantedByUserId)` → void

**Instance Admin:**
- `isInstanceAdmin(userId)` → boolean
- `promoteInstanceAdmin(userId)` → InstanceUserRole
- `demoteInstanceAdmin(userId)` → InstanceUserRole | null

**User Company Access:**
- `listUserCompanyAccess(userId)` → Membership[]
- `setUserCompanyAccess(userId, companyIds[])` → Membership[]

**Tables Used:**
- `companyMemberships` — Links principals to companies
- `principalPermissionGrants` — Granular permissions
- `instanceUserRoles` — Instance-level admin roles

---

## 3. SERVER-V2 NESTJS ARCHITECTURE PATTERN

### Module Structure

```
server-v2/src/modules/{feature}/
├── {feature}.controller.ts       # HTTP handlers
├── {feature}.module.ts           # NestJS wiring
├── {feature}.service.ts          # Business logic (@Injectable)
├── dto/
│   ├── {dto-name}.dto.ts
│   └── index.ts
└── index.ts
```

### Example: Companies Module

**Controller:**
```typescript
@Controller()
export class CompaniesController {
  @Get('companies')
  @UseGuards(BoardMutationGuard)
  list(@CurrentActor() actor: Actor) { ... }
  
  @Post('companies')
  @UseGuards(BoardMutationGuard)
  @UsePipes(new ZodValidationPipe(createCompanySchema))
  create(@Body() dto: CreateCompanyDto, @CurrentActor() actor: Actor, @Res() res: Response) { ... }
}
```

**Service:**
```typescript
@Injectable()
export class CompaniesService {
  constructor(@Inject(COMPANY_REPO) private readonly repo: ICompanyRepository) {}
  
  async list(actor: Actor): Promise<EnrichedCompany[]> {
    const all = await this.repo.findAll();
    if (actor.source === 'local_implicit' || actor.isInstanceAdmin) return all;
    const allowed = new Set(actor.companyIds ?? []);
    return all.filter(c => allowed.has(c.id));
  }
}
```

**Module:**
```typescript
@Module({
  controllers: [CompaniesController],
  providers: [
    CompaniesService,
    { provide: COMPANY_REPO, useClass: DrizzleCompanyRepository },
  ],
  exports: [CompaniesService],
})
export class CompaniesModule {}
```

**DTO:**
```typescript
import { createCompanySchema } from '@paperclipai/shared';
export { createCompanySchema };
export type CreateCompanyDto = z.infer<typeof createCompanySchema>;
```

### Repository Port Pattern

**Port (`server-v2/src/core/ports/`):**
```typescript
export const REPO_SYMBOL = Symbol('REPO');

export interface IRepository {
  findById(id: string): Promise<Entity | null>;
  create(data): Promise<Entity>;
  update(id: string, data): Promise<Entity | null>;
  remove(id: string): Promise<Entity | null>;
}
```

**Implementation (`server-v2/src/infrastructure/database/drizzle-*.repository.ts`):**
```typescript
export class DrizzleRepository implements IRepository {
  constructor(private readonly db: Db) {}
  
  async findById(id: string) {
    return this.db.select().from(table).where(eq(table.id, id)).then(rows => rows[0] ?? null);
  }
}
```

### Key Patterns
1. Dependency injection via `@Inject(SYMBOL)`
2. Guards: `@UseGuards(BoardMutationGuard)`
3. Actor decorator: `@CurrentActor() actor: Actor`
4. Validation: `@UsePipes(new ZodValidationPipe(schema))`
5. HTTP status: `res.status(201).json(...)`
6. Errors: NestJS exceptions (NotFoundException, ForbiddenException, etc.)

---

## 4. DATABASE SCHEMA

### Invites Table
```typescript
pgTable("invites", {
  id: uuid().primaryKey(),
  companyId: uuid().references(companies.id),
  inviteType: text().default("company_join"), // "company_join" | "bootstrap_ceo"
  tokenHash: text().unique(),                  // SHA-256 of token (never reveal plaintext)
  allowedJoinTypes: text().default("both"),    // "both" | "human" | "agent"
  defaultsPayload: jsonb(),                    // Optional defaults + agentMessage
  expiresAt: timestamp(),                      // TTL: 10 min
  invitedByUserId: text(),
  revokedAt: timestamp(),
  acceptedAt: timestamp(),
  createdAt, updatedAt: timestamp()
}, indexes)
```

### Join Requests Table
```typescript
pgTable("join_requests", {
  id: uuid().primaryKey(),
  inviteId: uuid().references(invites.id),    // One-to-one
  companyId: uuid().references(companies.id),
  requestType: text(),                        // "human" | "agent"
  status: text().default("pending_approval"),
  requestIp: text(),
  requestingUserId: text(),                   // For human requests
  requestEmailSnapshot: text(),
  agentName: text(),                          // For agent requests
  adapterType: text(),
  capabilities: text(),
  agentDefaultsPayload: jsonb(),              // Normalized OpenClaw config
  claimSecretHash: text(),                    // SHA-256 of secret
  claimSecretExpiresAt: timestamp(),          // TTL: 7 days
  claimSecretConsumedAt: timestamp(),
  createdAgentId: uuid().references(agents.id),
  approvedByUserId, approvedAt: timestamp(),
  rejectedByUserId, rejectedAt: timestamp(),
  createdAt, updatedAt: timestamp()
}, indexes)
```

### Company Memberships Table
```typescript
pgTable("companyMemberships", {
  id: uuid().primaryKey(),
  companyId: uuid(),
  principalType: text(),           // "user" | "agent"
  principalId: text(),
  status: text().default("active"), // "active" | "pending" | "suspended"
  membershipRole: text(),
  createdAt, updatedAt: timestamp()
})
```

### Principal Permission Grants Table
```typescript
pgTable("principalPermissionGrants", {
  id: uuid().primaryKey(),
  companyId: uuid(),
  principalType: text(),
  principalId: text(),
  permissionKey: text(),           // From PERMISSION_KEYS
  scope: jsonb(),                  // Optional scoped permissions
  grantedByUserId: text(),
  createdAt, updatedAt: timestamp()
})
```

---

## 5. SHARED CONSTANTS & SCHEMAS

**From `@paperclipai/shared`:**

- `INVITE_JOIN_TYPES = ["both", "human", "agent"]`
- `JOIN_REQUEST_TYPES = ["human", "agent"]`
- `JOIN_REQUEST_STATUSES = ["pending_approval", "approved", "rejected", ...]`
- `PERMISSION_KEYS = ["users:invite", "users:manage", "agents:hire", ...]`
- `AGENT_ADAPTER_TYPES = ["claude-local", "codex-local", "openclaw_gateway", ...]`

**Schemas:**
- `createCompanyInviteSchema` — Request validation
- `acceptInviteSchema` — Invite acceptance validation
- `claimJoinRequestApiKeySchema` — Claim secret validation
- `updateMemberPermissionsSchema` — Permission grant validation
- `updateUserCompanyAccessSchema` — User access update validation
- `listJoinRequestsQuerySchema` — Query filter validation

---

## 6. KEY BUSINESS LOGIC PATTERNS

### Invite Token Generation
- Format: `"pcp_invite_"` + 8 random alphanumeric chars
- TTL: 10 minutes from creation
- Storage: SHA-256 hash only (never store plaintext)
- Collision handling: Retry up to 5 times on hash collision

### Join Request Claim Secret
- Format: `"pcp_claim_"` + 24 random hex chars
- TTL: 7 days from creation
- Single-use: Marked consumed on successful claim
- Storage: SHA-256 hash only

### Invite Acceptance Replay (OpenClaw Gateway)
- Allowed only if: invite accepted + openclaw_gateway + join status in [pending_approval, approved]
- Merges old/new agent defaults for header/config
- Updates join request agentDefaultsPayload
- Updates created agent's adapter config if already approved

### Permission Resolution
```
canUser(companyId, userId, permissionKey):
  1. If isInstanceAdmin(userId) → true
  2. Check hasPermission(companyId, "user", userId, permissionKey)
  3. Requires: membership.status="active" + permission grant exists
```

### OpenClaw Gateway Defaults Normalization
- Validates URL is ws:// or wss://
- Extracts gateway token from headers (x-openclaw-token or x-openclaw-auth)
- Generates or validates Ed25519 device private key (PEM)
- Merges header maps from multiple sources
- Produces diagnostics for connectivity issues
- Supports replay with header merging

---

## 7. REQUIRED REPOSITORY METHODS

### Invites
- `findByTokenHash(tokenHash: string)` → Invite | null
- `create(data: CreateInviteInput)` → Invite
- `update(id: string, data: UpdateInviteInput)` → Invite | null
- `findByCompany(companyId: string, options?)` → Invite[]
- `revokeById(id: string)` → Invite | null

### Join Requests
- `findById(id: string)` → JoinRequest | null
- `findByInviteId(inviteId: string)` → JoinRequest | null
- `create(data: CreateJoinRequestInput)` → JoinRequest
- `update(id: string, data: UpdateJoinRequestInput)` → JoinRequest | null
- `findByCompany(companyId: string, filters?)` → JoinRequest[]
- `approve(id: string, approvedByUserId: string)` → JoinRequest | null
- `reject(id: string, rejectedByUserId: string)` → JoinRequest | null
- `claimApiKey(id: string, claimSecretHash: string)` → JoinRequest | null

### Memberships & Permissions
- `createMembership(companyId, principalType, principalId, status, membershipRole)` → Membership
- `removeMembership(id: string)` → Membership | null
- `grantPermissions(companyId, principalType, principalId, grants[], grantedByUserId)` → void
- `listCompanyMembers(companyId: string)` → Membership[]
- `getMembership(companyId, principalType, principalId)` → Membership | null
- `hasPermission(companyId, principalType, principalId, permissionKey)` → boolean

---

## 8. UNRESOLVED QUESTIONS

1. **Module Scope:** Unified access/invites module or separate invites/access modules?

2. **Repository Structure:** 
   - Single `AccessRepository` with invite + join + membership methods?
   - Separate `InviteRepository` and `JoinRequestRepository` interfaces?
   - Extend existing repositories?

3. **Permission Service:** Should membership/permissions have separate module?

4. **Bootstrap Invite Logic:** How/where to handle special bootstrap CEO flow?

5. **Authorization:** Guard-level or service-level for invite CRUD permissions?

6. **OpenClaw Normalization:** Utility function, module service, or dedicated adapter service?

7. **Activity Logging:** How to integrate with activity log? Same pattern as agents?

8. **Onboarding Manifest:** Generate in controller or dedicated service method?

9. **Token Handling:** Wrapper type for tokens vs. plain strings for type safety?

10. **Approval Flow:** Should join request approval logic live in access module or separate approvals module?

