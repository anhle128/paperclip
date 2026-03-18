## ADDED Requirements

### Requirement: Adapted test suite for server-v2
The system SHALL have a test suite adapted from old server's 61 test files that verifies identical behavior on server-v2.

#### Scenario: Test bootstrap uses NestJS testing module
- **WHEN** any adapted test runs
- **THEN** it boots the NestJS app via `@nestjs/testing` TestingModule instead of Express `createApp()`

#### Scenario: All old server test assertions pass against v2
- **WHEN** the full adapted test suite runs against server-v2
- **THEN** all status code and response shape assertions pass identically

#### Scenario: Test helper provides shared supertest instance
- **WHEN** a test file imports the test helper
- **THEN** it receives a supertest instance pointed at the NestJS test server

### Requirement: Contract snapshot tests for complex endpoints
The system SHALL have snapshot tests for complex aggregation endpoints verifying response shape parity.

#### Scenario: Dashboard endpoint shape matches
- **WHEN** GET `companies/:companyId/dashboard` returns on v2
- **THEN** response JSON structure matches the old server's response structure

#### Scenario: Cost aggregation endpoints shape matches
- **WHEN** any costs aggregation endpoint (by-agent, by-provider, summary, etc.) returns on v2
- **THEN** response JSON structure matches the old server's response structure

#### Scenario: Org chart endpoint shape matches
- **WHEN** GET `companies/:companyId/org` returns on v2
- **THEN** response JSON structure matches the old server's response structure
