/**
 * Invite entity interface — mirrors invites table from @paperclipai/db schema.
 */
export interface Invite {
  id: string;
  companyId: string;
  inviteType: string; // "company_join" | "bootstrap_ceo"
  tokenHash: string;
  allowedJoinTypes: string; // "both" | "human" | "agent"
  defaultsPayload: Record<string, unknown> | null;
  expiresAt: Date;
  invitedByUserId: string | null;
  revokedAt: Date | null;
  acceptedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
