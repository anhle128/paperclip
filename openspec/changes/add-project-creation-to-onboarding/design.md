## Context

The `OnboardingWizard` (`ui/src/components/OnboardingWizard.tsx`) is a 4-step dialog:
1. Create Company (name + goal)
2. Create Agent (CEO, adapter config)
3. Create Task (title + description)
4. Launch (creates issue, navigates to it)

Steps use `type Step = 1 | 2 | 3 | 4` and each step has a `handleStepXNext()` handler. The wizard already imports and uses `companiesApi`, `goalsApi`, `agentsApi`, `issuesApi`. The `projectsApi` exists at `ui/src/api/projects.ts` but is not used in the wizard.

The file is ~1300 lines and handles all steps inline. No server changes needed.

## Goals / Non-Goals

**Goals:**
- Add a "Create Project" step between Agent (step 2) and Task (step 3)
- Collect project name, optional description, optional CWD path
- Link the first task to the created project
- Maintain the existing wizard UX patterns (same card layout, Cmd+Enter shortcuts, back navigation)

**Non-Goals:**
- No workspace provisioning (just metadata)
- No goal linkage during onboarding
- No server/API changes
- No refactoring of the wizard into smaller files (separate concern)

## Decisions

### 1. Insert as Step 3, shift existing steps

**Decision**: New project step becomes Step 3. Current Step 3 (Task) → Step 4. Current Step 4 (Launch) → Step 5.

**Rationale**: Project logically comes after the agent (which needs a workspace) and before the task (which should be project-scoped). This is the natural flow: Company → Agent → Project → Task → Launch.

**Alternative**: Add project as an optional substep of Step 1 (Company). Rejected because it clutters company creation and projects are agent-workspace-centric, not company-centric.

### 2. Minimal fields: name + description + CWD

**Decision**: Only collect project name (required), description (optional), and CWD path (optional with folder picker hint).

**Rationale**: Mirrors `NewProjectDialog` simplicity. CWD is the most useful workspace field during onboarding since it sets up agent working directory context. Status defaults to `in_progress`.

### 3. Pre-select project in Task step

**Decision**: Store `createdProjectId` in state. In Step 4 (Task), pass `projectId` to `issuesApi.create()`.

**Rationale**: The whole point of adding project creation to onboarding is to scope the first task to a project. Without this linkage, the step is pointless.

### 4. Make project step skippable

**Decision**: Allow "Skip" to proceed without creating a project. The task step then works as before (no project linkage).

**Rationale**: Not all companies need projects immediately (e.g., solo CEO doing strategy). Forcing it adds friction.

## Risks / Trade-offs

- **Longer wizard**: 5 steps vs 4 may feel heavier → Mitigated by making project step skippable with clear "Skip" button
- **File size**: OnboardingWizard.tsx is already ~1300 lines, adding ~80 more → Acceptable for this change; modularization is a separate concern
- **Step indicator width**: 5 dots instead of 4 → Minor visual adjustment, existing step indicator pattern scales fine
