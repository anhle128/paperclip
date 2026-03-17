export interface Company {
  id: string;
  name: string;
  description: string | null;
  status: string;
  pauseReason: string | null;
  pausedAt: Date | null;
  issuePrefix: string;
  issueCounter: number;
  budgetMonthlyCents: number;
  spentMonthlyCents: number;
  requireBoardApprovalForNewAgents: boolean;
  brandColor: string | null;
  createdAt: Date;
  updatedAt: Date;
}
