## MODIFIED Requirements

### Requirement: CRUD-1 Companies module
The companies module SHALL include import/export endpoints from the old server's companies route file: company export, import preview, and import execution.

#### Scenario: Company export endpoint responds
- **WHEN** POST `companies/:companyId/export` is called on server-v2
- **THEN** system returns 200 with serialized company data matching old server output

#### Scenario: Import preview endpoint responds
- **WHEN** POST `companies/import/preview` is called on server-v2
- **THEN** system returns 200 with import preview matching old server output

#### Scenario: Import execution endpoint responds
- **WHEN** POST `companies/import` is called on server-v2
- **THEN** system creates the imported company and returns 201 matching old server output
