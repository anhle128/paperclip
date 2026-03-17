import type { Project, ProjectWithGoals, ProjectWorkspace } from '../entities/project.entity.js';

export const PROJECT_REPO = Symbol('PROJECT_REPO');

export interface IProjectRepository {
  findByCompany(companyId: string): Promise<ProjectWithGoals[]>;
  findById(id: string): Promise<ProjectWithGoals | null>;
  create(companyId: string, data: Partial<Project> & { name: string; goalIds?: string[] }): Promise<ProjectWithGoals>;
  update(id: string, data: Partial<Project> & { goalIds?: string[] }): Promise<ProjectWithGoals | null>;
  delete(id: string): Promise<ProjectWithGoals | null>;
  resolveByReference(companyId: string, reference: string): Promise<{ project: { id: string; companyId: string; urlKey: string } | null; ambiguous: boolean }>;
  listWorkspaces(projectId: string): Promise<ProjectWorkspace[]>;
  createWorkspace(projectId: string, data: CreateWorkspaceInput): Promise<ProjectWorkspace | null>;
  updateWorkspace(projectId: string, workspaceId: string, data: Partial<CreateWorkspaceInput>): Promise<ProjectWorkspace | null>;
  removeWorkspace(projectId: string, workspaceId: string): Promise<ProjectWorkspace | null>;
}

export interface CreateWorkspaceInput {
  name?: string | null;
  cwd?: string | null;
  repoUrl?: string | null;
  repoRef?: string | null;
  metadata?: Record<string, unknown> | null;
  isPrimary?: boolean;
}
