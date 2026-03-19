## ADDED Requirements

### Requirement: Company export and import
The system SHALL provide endpoints for company data portability (export and import).

#### Scenario: Export company data
- **WHEN** POST `companies/:companyId/export` is called with valid export options body
- **THEN** system returns 200 with serialized company data JSON

#### Scenario: Preview import
- **WHEN** POST `companies/import/preview` is called with import data body
- **THEN** system returns 200 with preview of what would be imported (entity counts, conflicts)

#### Scenario: Execute import
- **WHEN** POST `companies/import` is called with import data body
- **THEN** system imports the company data and returns 201 with the created company

### Requirement: Invite test resolution
The system SHALL provide an endpoint for testing invite token resolution.

#### Scenario: Test invite resolution
- **WHEN** GET `invites/:token/test-resolution` is called
- **THEN** system returns 200 with the resolved invite details without accepting it

### Requirement: Plugin UI static file serving
The system SHALL serve static UI files for installed plugins.

#### Scenario: Serve plugin UI file
- **WHEN** GET `_plugins/:pluginId/ui/*filePath` is called
- **THEN** system serves the static file from the plugin's UI build directory with correct MIME type

#### Scenario: Plugin UI file not found
- **WHEN** GET `_plugins/:pluginId/ui/*filePath` is called for a non-existent file
- **THEN** system returns 404
