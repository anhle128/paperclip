## 1. State and Type Changes

- [x] 1.1 Change `Step` type from `1 | 2 | 3 | 4` to `1 | 2 | 3 | 4 | 5`
- [x] 1.2 Add state variables: `projectName`, `projectDescription`, `projectCwd`, `createdProjectId`
- [x] 1.3 Import `projectsApi` from `../api/projects` and `FolderOpen` icon (already imported)

## 2. Step Handler Logic

- [x] 2.1 Create `handleStep3Next()` — call `projectsApi.create(companyId, { name, description, status: 'in_progress' })`, store `createdProjectId`, advance to step 4
- [x] 2.2 Create `handleStep3Skip()` — set `createdProjectId` to null, advance to step 4
- [x] 2.3 Rename current `handleStep3Next` (task step) to `handleStep4Next` and update to pass `projectId: createdProjectId` to `issuesApi.create()` when available
- [x] 2.4 Rename current `handleLaunch` to `handleStep5Launch` (or keep as `handleLaunch`) and update step reference from 4 to 5

## 3. Step Number Shifts

- [x] 3.1 Update all `step === 3` conditionals (current task UI) to `step === 4`
- [x] 3.2 Update all `step === 4` conditionals (current launch UI) to `step === 5`
- [x] 3.3 Update `handleKeyDown` Cmd+Enter cases for the new step mapping
- [x] 3.4 Update step indicator dots/progress from 4 to 5 steps
- [x] 3.5 Update back button navigation (step 4 goes back to 3, step 5 goes back to 4)

## 4. Project Step UI (New Step 3)

- [x] 4.1 Add step 3 render block with project name input (required, auto-focused), description textarea (optional), and CWD path input (optional)
- [x] 4.2 Add "Skip" button alongside "Next" in step 3 footer
- [x] 4.3 Style consistently with existing steps (same card layout, spacing, section headers)

## 5. Task Step Integration

- [x] 5.1 In step 4 (task creation), show a subtle indicator of the linked project name if one was created
- [x] 5.2 Pass `projectId: createdProjectId` in the `issuesApi.create()` call in `handleLaunch`

## 6. Cleanup and Reset

- [x] 6.1 Add project state variables to the `reset()` function
- [x] 6.2 Verify `initialStep` option still works correctly with the new 5-step flow

## 7. Verification

- [x] 7.1 Run `pnpm typecheck` to verify no type errors
- [ ] 7.2 Manual test: complete full onboarding with project creation → verify project exists and task is linked
- [ ] 7.3 Manual test: skip project step → verify task created without project linkage
