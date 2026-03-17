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
