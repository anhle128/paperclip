import type { Invite } from '../entities/invite.entity.js';
import type { JoinRequest } from '../entities/join-request.entity.js';

export const ACCESS_REPO = Symbol('ACCESS_REPO');

export interface CreateInviteInput {
  companyId: string;
  inviteType: string;
  allowedJoinTypes: string;
  defaultsPayload: Record<string, unknown> | null;
  expiresAt: Date;
  invitedByUserId: string | null;
  tokenHash: string;
}

export interface CreateJoinRequestInput {
  inviteId: string;
  companyId: string;
  requestType: string;
  status: string;
  requestIp: string | null;
  requestingUserId: string | null;
  requestEmailSnapshot: string | null;
  agentName: string | null;
  adapterType: string | null;
  capabilities: string | null;
  agentDefaultsPayload: Record<string, unknown> | null;
  claimSecretHash: string | null;
  claimSecretExpiresAt: Date | null;
}

export interface IAccessRepository {
  // Invite operations
  findInviteByTokenHash(tokenHash: string): Promise<Invite | null>;
  findInviteById(id: string): Promise<Invite | null>;
  createInvite(data: CreateInviteInput): Promise<Invite>;
  revokeInvite(id: string): Promise<Invite | null>;
  markInviteAccepted(id: string): Promise<Invite | null>;

  // Join request operations
  findJoinRequestByInviteId(inviteId: string): Promise<JoinRequest | null>;
  createJoinRequestInTransaction(
    inviteId: string,
    data: Omit<CreateJoinRequestInput, 'inviteId'>,
  ): Promise<JoinRequest>;
  updateJoinRequest(
    id: string,
    data: Partial<Pick<JoinRequest, 'requestIp' | 'agentName' | 'capabilities' | 'adapterType' | 'agentDefaultsPayload'>>,
  ): Promise<JoinRequest | null>;

  // Instance admin operations
  isInstanceAdmin(userId: string): Promise<boolean>;
  promoteInstanceAdmin(userId: string): Promise<void>;
}
