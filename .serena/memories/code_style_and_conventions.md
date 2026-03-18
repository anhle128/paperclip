# Code Style & Conventions

## Naming
- **Files:** kebab-case with descriptive names (e.g., `drizzle-agent.repository.ts`, `actor.guard.ts`)
- **Classes:** PascalCase (e.g., `AgentsController`, `AgentsService`)
- **Methods:** camelCase (e.g., `getById`, `testAdapterEnvironment`)
- **Interfaces/Types:** PascalCase, no `I` prefix

## NestJS Patterns
- Controllers use decorators: `@Controller()`, `@Get()`, `@Post()`, `@Put()`, `@Delete()`
- Services injected via constructor DI
- Guards: `ActorGuard`, `BoardMutationGuard`, `CompanyMemberGuard`
- Custom decorators: `@CurrentActor()`, `@Public()`
- Validation via `ZodValidationPipe` (not class-validator)
- Barrel exports via `index.ts` files in each directory

## Clean Architecture
- **Entities** in `core/entities/` — pure data types, no framework deps
- **Ports** in `core/ports/` — abstract repository interfaces
- **Adapters** in `infrastructure/database/` — Drizzle implementations prefixed with `drizzle-`
- **Modules** in `modules/` — feature grouping (controller + service + module)

## File Organization
- Each module has: `*.module.ts`, `*.controller.ts`, `*.service.ts`
- Some modules split controllers by concern (e.g., `issues.controller.ts`, `issues-attachment.controller.ts`, `issues-checkout.controller.ts`)
- Max 200 lines per file — split if larger

## TypeScript
- Strict mode, ESM modules
- Decorators enabled (`emitDecoratorMetadata`, `experimentalDecorators`)
- Zod for runtime validation (not class-validator/class-transformer)

## General
- YAGNI / KISS / DRY principles
- No mocks in tests — use real database
- Conventional commits (feat:, fix:, docs:, refactor:, test:, chore:)
