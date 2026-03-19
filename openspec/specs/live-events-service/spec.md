## ADDED Requirements

### Requirement: Injectable Live Events Service
The system SHALL provide a NestJS injectable `LiveEventsService` that wraps the shared EventEmitter from `@paperclipai/server/services/live-events`.

#### Scenario: Service is injectable via NestJS DI
- **WHEN** a NestJS provider declares `LiveEventsService` as a constructor dependency
- **THEN** the service is resolved and injected by the IoC container

### Requirement: Company-Scoped Event Publishing
The `LiveEventsService` SHALL expose a `publish()` method that delegates to `publishLiveEvent()` for company-scoped events.

#### Scenario: Publishing a company event
- **WHEN** `publish({ companyId, type, payload })` is called
- **THEN** the event is emitted on the company's EventEmitter channel

### Requirement: Global Event Publishing
The `LiveEventsService` SHALL expose a `publishGlobal()` method that delegates to `publishGlobalLiveEvent()` for instance-wide events.

#### Scenario: Publishing a global event
- **WHEN** `publishGlobal({ type, payload })` is called
- **THEN** the event is emitted on the `"*"` EventEmitter channel

### Requirement: Company-Scoped Subscription
The `LiveEventsService` SHALL expose a `subscribeCompany()` method returning an unsubscribe function.

#### Scenario: Subscribing to company events
- **WHEN** `subscribeCompany(companyId, listener)` is called
- **THEN** the listener receives events published to that company's channel
- **WHEN** the returned unsubscribe function is called
- **THEN** the listener stops receiving events

### Requirement: Global Subscription
The `LiveEventsService` SHALL expose a `subscribeGlobal()` method returning an unsubscribe function.

#### Scenario: Subscribing to global events
- **WHEN** `subscribeGlobal(listener)` is called
- **THEN** the listener receives events published to the `"*"` channel
- **WHEN** the returned unsubscribe function is called
- **THEN** the listener stops receiving events
