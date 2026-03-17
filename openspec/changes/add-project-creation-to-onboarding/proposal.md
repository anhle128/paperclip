## Why

The onboarding wizard (Steps: Company → Agent → Task → Launch) skips project creation entirely. New users land with tasks floating outside any project, making it harder to organize work from the start. Adding a project step gives agents a workspace context (CWD, repo) and lets users structure their company properly during setup — not as an afterthought.

## What Changes

- Insert a new **Step 3: Create Project** between the current Step 2 (Agent) and Step 3 (Task), shifting current steps 3→4 and 4→5
- The step collects: project name, optional description, optional CWD/workspace path
- On "Next", calls `projectsApi.create()` and links the first task to this project in Step 4
- The new task step (now Step 4) pre-selects the created project so the first issue is project-scoped
- Step type changes from `1|2|3|4` to `1|2|3|4|5`

**Non-goals:**
- No changes to the server/API — `POST /companies/:companyId/projects` already exists
- No workspace provisioning during onboarding — just basic project metadata
- No goal linkage in onboarding — can be done later from the project detail page

## Capabilities

### New Capabilities

None — this is a UI-only change using existing API and components.

### Modified Capabilities

- `ui-board`: Adding a project creation step to the onboarding wizard flow, changing the step count from 4 to 5

## Impact

- **UI**: `ui/src/components/OnboardingWizard.tsx` — main file affected (add step, shift step numbers, wire projectsApi)
- **API**: No changes — uses existing `POST /companies/:companyId/projects`
- **Types**: `Step` type changes from `1|2|3|4` to `1|2|3|4|5`
- **Dependencies**: Import `projectsApi` from `ui/src/api/projects.ts` (already exists)
