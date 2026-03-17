export interface Project {
  id: string;
  companyId: string;
  goalId: string | null;
  name: string;
  description: string | null;
  status: string;
  leadAgentId: string | null;
  targetDate: Date | null;
  color: string | null;
  pauseReason: string | null;
  pausedAt: Date | null;
  executionWorkspacePolicy: Record<string, unknown> | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProjectGoalRef {
  id: string;
  title: string;
}

export interface ProjectWorkspace {
  id: string;
  companyId: string;
  projectId: string;
  name: string;
  cwd: string | null;
  repoUrl: string | null;
  repoRef: string | null;
  metadata: Record<string, unknown> | null;
  isPrimary: boolean;
  runtimeServices?: unknown[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ProjectWithGoals extends Project {
  urlKey: string;
  goalIds: string[];
  goals: ProjectGoalRef[];
  workspaces: ProjectWorkspace[];
  primaryWorkspace: ProjectWorkspace | null;
}
