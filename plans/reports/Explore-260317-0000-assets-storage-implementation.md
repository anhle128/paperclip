# Assets/Storage Implementation Exploration Report

## 1. Routes/Assets.ts - All Endpoints

### Endpoints Overview
**File:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server/src/routes/assets.ts`

#### POST /companies/:companyId/assets/images
- **Purpose:** Upload asset images to a company namespace
- **Auth:** Company access required (via `assertCompanyAccess`)
- **Multer Config:** `memoryStorage()`, max 1 file, size limit = `MAX_ATTACHMENT_BYTES` (10 MB default)
- **Request Body:**
  - FormData with `file` field (required)
  - Optional `namespace` field in body (defaults to "general")
- **Content-Type Validation:**
  - Default allowed types: image/png, image/jpeg, image/jpg, image/webp, image/gif, image/svg+xml
  - Configurable via `PAPERCLIP_ALLOWED_ATTACHMENT_TYPES` env var (supports wildcards like "image/*")
- **SVG Handling:** Sanitized with DOMPurify - blocks event handlers, external hrefs
- **Response:** 201 Created
  ```json
  {
    "assetId": "uuid",
    "companyId": "uuid",
    "provider": "local_disk|s3",
    "objectKey": "{companyId}/{namespace}/{year}/{month}/{day}/{uuid}-{stem}{ext}",
    "contentType": "mime/type",
    "byteSize": 12345,
    "sha256": "hex-string",
    "originalFilename": "name.ext",
    "createdByAgentId": "uuid|null",
    "createdByUserId": "string|null",
    "createdAt": "iso-timestamp",
    "updatedAt": "iso-timestamp",
    "contentPath": "/api/assets/{assetId}/content"
  }
  ```
- **Error Responses:**
  - 400: Missing file field or invalid metadata
  - 422: File too large, unsupported type, SVG sanitization failed, empty image
  - 403: Company access denied

#### POST /companies/:companyId/logo
- **Purpose:** Upload company logo image
- **Auth:** Company access required
- **Multer Config:** Same as images (memory storage, 10 MB limit)
- **Content-Type Validation:**
  - Strict whitelist: png, jpeg, jpg, webp, gif, svg+xml ONLY (no wildcards)
- **SVG Handling:** Sanitized same as image uploads
- **Namespace:** Fixed to "assets/companies"
- **Response:** 201 Created (identical schema to /assets/images)
- **Error Responses:** Same as image upload

#### GET /assets/:assetId/content
- **Purpose:** Download/serve asset file content
- **Auth:** Company access required (validates assetId belongs to requester's company)
- **Response Headers:**
  - `Content-Type`: From asset metadata or storage provider
  - `Content-Length`: From asset.byteSize or provider metadata
  - `Cache-Control`: "private, max-age=60" (1 min cache)
  - `X-Content-Type-Options`: "nosniff" (security)
  - `Content-Disposition`: "inline" with filename (prevents download prompt)
  - **SVG-specific CSP:** "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'"
- **Response Body:** Stream from storage provider (local disk or S3)
- **Error Responses:**
  - 404: Asset not found
  - 403: Company access denied

---

## 2. Storage Interface & Services

### StorageService Interface
**File:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server/src/storage/types.ts`

```typescript
interface StorageService {
  provider: "local_disk" | "s3"
  putFile(input: PutFileInput): Promise<PutFileResult>
  getObject(companyId: string, objectKey: string): Promise<GetObjectResult>
  headObject(companyId: string, objectKey: string): Promise<HeadObjectResult>
  deleteObject(companyId: string, objectKey: string): Promise<void>
}

interface PutFileInput {
  companyId: string
  namespace: string              // e.g., "assets/general", "assets/companies"
  originalFilename: string | null
  contentType: string
  body: Buffer                    // In-memory buffer from multer
}

interface PutFileResult {
  provider: "local_disk" | "s3"
  objectKey: string              // Built by service
  contentType: string
  byteSize: number
  sha256: string                 // Computed from body
  originalFilename: string | null
}

interface GetObjectResult {
  stream: Readable
  contentType?: string
  contentLength?: number
  etag?: string
  lastModified?: Date
}

interface HeadObjectResult {
  exists: boolean
  contentType?: string
  contentLength?: number
  etag?: string
  lastModified?: Date
}
```

### StorageService Implementation (service.ts)
**File:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server/src/storage/service.ts`

**Key Functions:**

1. **buildObjectKey()** - Constructs S3-like path:
   - Format: `{companyId}/{namespace}/{year}/{month}/{day}/{uuid}-{stem}{ext}`
   - Example: `company-123/assets/general/2025/03/17/550e8400-e29b-41d4-a716-446655440000-logo.png`
   - Uses UTC date for consistency
   - Filename normalized: alphanumeric+dots+hyphens, 120 char limit per segment
   - UUID suffix ensures uniqueness

2. **sanitizeSegment()** - Normalizes path components:
   - Replaces non-alphanumeric chars with underscore
   - Collapses underscores, removes leading/trailing underscores
   - Defaults to "file" if empty
   - Max 120 chars per segment

3. **normalizeNamespace()** - Validates namespace:
   - Splits on "/", trims segments, filters empty, sanitizes each
   - Defaults to "misc" if empty
   - Rejoins with "/"

4. **putFile()** - Main upload logic:
   - Validates all inputs (required fields, Buffer type, non-empty)
   - Builds object key
   - Computes SHA256 hash
   - Delegates to provider's `putObject()`
   - Returns metadata for DB storage

5. **getObject() / headObject() / deleteObject()** - Delegation:
   - Validates object key belongs to company (must start with "{companyId}/", no "..")
   - Delegates to provider
   - Ensures company isolation

---

## 3. Local Disk Provider

**File:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server/src/storage/local-disk-provider.ts`

### Configuration
- Base directory: `~/.paperclip/instances/default/data/storage` (default)
- Path traversal attack protection: validates resolved paths stay within base dir

### Operations

1. **putObject()**
   - Creates nested directories recursively
   - Writes to temp file first (atomic move):
     - Temp name: `{targetPath}.tmp-{timestamp}-{random}`
     - Ensures incomplete writes don't corrupt storage
   - Renames temp → final atomically

2. **getObject()**
   - Validates file exists and is regular file
   - Returns `fs.createReadStream()` (streaming, not buffered)
   - Includes file stats (size, mtime)

3. **headObject()**
   - Returns { exists: true/false, contentLength, lastModified }
   - Uses `fs.stat()`

4. **deleteObject()**
   - Idempotent (doesn't throw on missing file)
   - Silently ignores errors

---

## 4. S3 Provider

**File:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server/src/storage/s3-provider.ts`

### Configuration
```typescript
interface S3ProviderConfig {
  bucket: string              // Required
  region: string              // Required
  endpoint?: string           // Custom endpoint (MinIO, etc.)
  prefix?: string             // Optional key prefix
  forcePathStyle?: boolean    // Path-style addressing (default: virtual-hosted)
}
```

### Operations

1. **putObject()**
   - AWS SDK v3 `PutObjectCommand`
   - Includes ContentType, ContentLength headers
   - Supports custom endpoint + prefix

2. **getObject()**
   - AWS SDK v3 `GetObjectCommand`
   - Converts S3 response body to Node Readable stream
   - Handles multiple body types: Web Streams, ArrayBuffer
   - Returns etag, lastModified, contentType

3. **headObject()**
   - AWS SDK v3 `HeadObjectCommand`
   - Same metadata as getObject but without stream

4. **Error Handling:**
   - "NoSuchKey" / "NotFound" → notFound exception
   - Other errors bubble up

---

## 5. Multipart Upload Handling

### Current Implementation: In-Memory Buffering with Multer

**Method:** Multer memory storage (NOT streaming multipart)

**Flow:**
1. Multer parses multipart form in Express middleware
2. Entire file buffered in memory (`multer.memoryStorage()`)
3. File accessed via `req.file` object after parsing
4. Buffer passed to `storage.putFile()`

**Config:**
```typescript
const assetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { 
    fileSize: MAX_ATTACHMENT_BYTES,  // 10 MB default (configurable)
    files: 1                          // Single file only
  }
})
```

**Constraints:**
- Maximum 10 MB file size (env: `PAPERCLIP_ATTACHMENT_MAX_BYTES`)
- Single file per request
- Entire file loaded into RAM during upload
- No streaming of uploads from client → server

**Error Handling:**
- `multer.MulterError` caught explicitly
- `LIMIT_FILE_SIZE` → 422 Unprocessable Entity
- Other multer errors → 400 Bad Request

---

## 6. Database Schema - Assets Table

**File:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/packages/db/src/schema/assets.ts`

```sql
CREATE TABLE assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id),
  provider TEXT NOT NULL,           -- "local_disk" or "s3"
  object_key TEXT NOT NULL,         -- {companyId}/{namespace}/{date}/{uuid-name}
  content_type TEXT NOT NULL,       -- mime/type
  byte_size INTEGER NOT NULL,       -- file size in bytes
  sha256 TEXT NOT NULL,             -- hex-encoded SHA256 hash
  original_filename TEXT,           -- user-provided filename
  created_by_agent_id UUID REFERENCES agents(id),
  created_by_user_id TEXT,          -- Better Auth user ID
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  updated_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX assets_company_created_idx ON assets(company_id, created_at);
CREATE INDEX assets_company_provider_idx ON assets(company_id, provider);
CREATE UNIQUE INDEX assets_company_object_key_uq ON assets(company_id, object_key);
```

**Relationships:**
- `assets.company_id` → `companies.id` (required)
- `assets.created_by_agent_id` → `agents.id` (optional)
- Linked to issues via `issue_attachments` join table

### Issue Attachments Table
**File:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/packages/db/src/schema/issue_attachments.ts`

```sql
CREATE TABLE issue_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id),
  issue_id UUID NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  issue_comment_id UUID REFERENCES issue_comments(id) ON DELETE SET NULL,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  updated_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX issue_attachments_company_issue_idx ON issue_attachments(company_id, issue_id);
CREATE INDEX issue_attachments_issue_comment_idx ON issue_attachments(issue_comment_id);
CREATE UNIQUE INDEX issue_attachments_asset_uq ON issue_attachments(asset_id);
```

**Note:** One asset can only be attached once (unique asset_id), but can be referenced by multiple issues if manually linked.

---

## 7. File Downloads/Serving

### Content Serving (GET /assets/:assetId/content)

**Security Headers:**
- `Content-Type-Options: nosniff` - Prevents browser from sniffing MIME type
- `Cache-Control: private, max-age=60` - 1-minute cache for user's browser only
- `Content-Disposition: inline` - Renders in browser instead of download
- **SVG-specific CSP:** Prevents SVG from executing scripts, only allows `data:` URIs for images

**Response Flow:**
1. Fetch asset metadata from DB (includes objectKey, contentType, byteSize)
2. Call `storage.getObject(companyId, objectKey)` → returns Readable stream
3. Set response headers (content-type, length, cache, CSP)
4. Pipe stream to response

**Provider-Specific Behavior:**
- **Local Disk:** Returns `fs.createReadStream()` - efficient, doesn't buffer
- **S3:** Converts S3 SDK response to Node.js Readable stream

**Error Handling:**
- 404 if asset not found in DB
- 403 if company access validation fails
- Stream errors propagated to error handler middleware

---

## 8. Asset Service

**File:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server/src/services/assets.ts`

```typescript
interface AssetService {
  create(companyId: string, data: Omit<AssetInsert, "companyId">): Promise<Asset>
  getById(id: string): Promise<Asset | null>
}
```

**Operations:**
- `create()`: Inserts asset record, returns full record with ID
- `getById()`: Fetch asset by ID (no company isolation check here - caller responsible)

---

## 9. Content-Type Configuration

**File:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server/src/attachment-types.ts`

### Default Allowed Types (Image Uploads)
```
image/png, image/jpeg, image/jpg, image/webp, image/gif, 
application/pdf, text/markdown, text/plain, application/json, 
text/csv, text/html
```

### Configuration
- **Env Variable:** `PAPERCLIP_ALLOWED_ATTACHMENT_TYPES`
- **Format:** Comma-separated MIME types or patterns
- **Supported Patterns:**
  - Exact: `application/pdf`
  - Wildcards: `image/*` or `application/vnd.openxmlformats-officedocument.*`
  - Match-all: `*`

**Example:**
```bash
PAPERCLIP_ALLOWED_ATTACHMENT_TYPES="image/*,application/pdf,text/*"
```

### Content-Type Matching Logic
- Patterns ending with `/*` or `.*` match by prefix
- Exact matching for non-wildcard patterns
- Case-insensitive comparison

---

## 10. Storage Provider Selection

**File:** `/Users/dale/Desktop/workspace/opensources/refactor-server-ralph/server/src/storage/provider-registry.ts` & `index.ts`

### Configuration (via config.ts)
```
storageProvider = "local_disk" | "s3"

If local_disk:
  storageLocalDiskBaseDir = "~/.paperclip/instances/default/data/storage"

If s3:
  storageS3Bucket = required
  storageS3Region = required
  storageS3Endpoint = optional (for MinIO, etc.)
  storageS3Prefix = optional
  storageS3ForcePathStyle = optional (true for MinIO/Ceph)
```

### Lazy Loading
- Cached in module-level variable
- Signature recomputed on config reload
- Re-instantiates provider only if config changed

---

## 11. Activity Logging

**Logged Actions:**
- **Action:** `asset.created`
- **Entity Type:** `asset`
- **Details Captured:**
  - originalFilename
  - contentType
  - byteSize
  - namespace (for logo uploads)
- **Actor Info:** agentId, userId (if user), actorType, runId

---

## Summary Table

| Aspect | Implementation |
|--------|-----------------|
| **Upload Method** | Multer memory storage (in-memory buffering) |
| **Max File Size** | 10 MB (env: `PAPERCLIP_ATTACHMENT_MAX_BYTES`) |
| **Allowed Types** | Configurable via `PAPERCLIP_ALLOWED_ATTACHMENT_TYPES` |
| **SVG Security** | Sanitized with DOMPurify, event handlers + external links blocked |
| **Storage Providers** | Local disk (default) or S3-compatible |
| **Object Path Format** | `{companyId}/{namespace}/{year}/{month}/{day}/{uuid-filename}` |
| **Download Streaming** | Yes (via provider, not buffered in memory) |
| **Cache Control** | 1 minute (private, for user's browser) |
| **Company Isolation** | Enforced at route level + object key prefix validation |
| **Database Table** | `assets` with unique (company_id, object_key) constraint |
| **Attachment Linking** | Via `issue_attachments` join table (one asset → one unique record) |

