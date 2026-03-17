import {
  createProjectWorkspaceSchema,
  updateProjectWorkspaceSchema,
  type CreateProjectWorkspace,
  type UpdateProjectWorkspace,
} from '@paperclipai/shared';

export { createProjectWorkspaceSchema, updateProjectWorkspaceSchema };
export type CreateWorkspaceDto = CreateProjectWorkspace;
export type UpdateWorkspaceDto = UpdateProjectWorkspace;
