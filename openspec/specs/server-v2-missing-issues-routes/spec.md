## ADDED Requirements

### Requirement: Issue label management
The system SHALL provide CRUD endpoints for issue labels within a company.

#### Scenario: List company labels
- **WHEN** GET `companies/:companyId/labels` is called
- **THEN** system returns 200 with array of issue labels

#### Scenario: Create label
- **WHEN** POST `companies/:companyId/labels` is called with valid label body
- **THEN** system creates the label and returns 201

#### Scenario: Delete label
- **WHEN** DELETE `labels/:labelId` is called
- **THEN** system deletes the label and returns 200

### Requirement: Issue document management
The system SHALL provide CRUD endpoints for issue documents with revision history.

#### Scenario: List issue documents
- **WHEN** GET `issues/:id/documents` is called
- **THEN** system returns 200 with array of document metadata

#### Scenario: Get document by key
- **WHEN** GET `issues/:id/documents/:key` is called
- **THEN** system returns 200 with document content

#### Scenario: Upsert document
- **WHEN** PUT `issues/:id/documents/:key` is called with valid document body
- **THEN** system creates or updates the document and returns 200

#### Scenario: Get document revisions
- **WHEN** GET `issues/:id/documents/:key/revisions` is called
- **THEN** system returns 200 with array of revision history entries

#### Scenario: Delete document
- **WHEN** DELETE `issues/:id/documents/:key` is called
- **THEN** system deletes the document and returns 200

### Requirement: Issue comment management
The system SHALL provide endpoints for listing and creating issue comments.

#### Scenario: List issue comments
- **WHEN** GET `issues/:id/comments` is called
- **THEN** system returns 200 with array of comments

#### Scenario: Get specific comment
- **WHEN** GET `issues/:id/comments/:commentId` is called
- **THEN** system returns 200 with the comment detail

#### Scenario: Create issue comment
- **WHEN** POST `issues/:id/comments` is called with valid comment body
- **THEN** system creates the comment and returns 201

### Requirement: Issue-approval linkage
The system SHALL provide endpoints for linking/unlinking approvals to issues.

#### Scenario: List issue approvals
- **WHEN** GET `issues/:id/approvals` is called
- **THEN** system returns 200 with array of linked approvals

#### Scenario: Link approval to issue
- **WHEN** POST `issues/:id/approvals` is called with valid approval linkage body
- **THEN** system links the approval and returns 201

#### Scenario: Unlink approval from issue
- **WHEN** DELETE `issues/:id/approvals/:approvalId` is called
- **THEN** system removes the linkage and returns 200

### Requirement: Issue heartbeat context and read tracking
The system SHALL provide endpoints for heartbeat context and marking issues as read.

#### Scenario: Get issue heartbeat context
- **WHEN** GET `issues/:id/heartbeat-context` is called
- **THEN** system returns 200 with context data for heartbeat execution

#### Scenario: Mark issue as read
- **WHEN** POST `issues/:id/read` is called
- **THEN** system marks the issue as read for the current actor and returns 200
