/**
 * JoinRequest entity interface — mirrors join_requests table from @paperclipai/db schema.
 */
export interface JoinRequest {
  id: string;
  inviteId: string;
  companyId: string;
  requestType: string; // "human" | "agent"
  status: string; // "pending_approval" | "approved" | "rejected"
  requestIp: string | null;
  requestingUserId: string | null;
  requestEmailSnapshot: string | null;
  agentName: string | null;
  adapterType: string | null;
  capabilities: string | null;
  agentDefaultsPayload: Record<string, unknown> | null;
  claimSecretHash: string | null;
  claimSecretExpiresAt: Date | null;
  claimSecretConsumedAt: Date | null;
  createdAgentId: string | null;
  approvedByUserId: string | null;
  approvedAt: Date | null;
  rejectedByUserId: string | null;
  rejectedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
