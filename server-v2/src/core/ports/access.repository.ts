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

export interface CompanyMembership {
  id: string;
  companyId: string;
  principalType: string;
  principalId: string;
  status: string;
  membershipRole: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface GrantInput {
  permissionKey: string;
  scope?: Record<string, unknown> | null;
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
  findJoinRequestById(id: string): Promise<JoinRequest | null>;
  listJoinRequestsByCompany(companyId: string): Promise<JoinRequest[]>;
  createJoinRequestInTransaction(
    inviteId: string,
    data: Omit<CreateJoinRequestInput, 'inviteId'>,
  ): Promise<JoinRequest>;
  updateJoinRequest(
    id: string,
    data: Partial<Pick<JoinRequest, 'requestIp' | 'agentName' | 'capabilities' | 'adapterType' | 'agentDefaultsPayload'>>,
  ): Promise<JoinRequest | null>;
  approveJoinRequest(id: string, approvedByUserId: string | null, createdAgentId: string | null): Promise<JoinRequest | null>;
  rejectJoinRequest(id: string, rejectedByUserId: string | null): Promise<JoinRequest | null>;
  consumeClaimSecret(id: string): Promise<JoinRequest | null>;

  // Membership operations
  listMembers(companyId: string): Promise<CompanyMembership[]>;
  getMembership(companyId: string, principalType: string, principalId: string): Promise<CompanyMembership | null>;
  ensureMembership(companyId: string, principalType: string, principalId: string, membershipRole: string | null, status: string): Promise<CompanyMembership>;
  setMemberPermissions(companyId: string, memberId: string, grants: GrantInput[], grantedByUserId: string | null): Promise<CompanyMembership | null>;
  setPrincipalGrants(companyId: string, principalType: string, principalId: string, grants: GrantInput[], grantedByUserId: string | null): Promise<void>;
  hasPermission(companyId: string, principalType: string, principalId: string, permissionKey: string): Promise<boolean>;
  canUser(companyId: string, userId: string, permissionKey: string): Promise<boolean>;

  // Instance admin operations
  isInstanceAdmin(userId: string): Promise<boolean>;
  promoteInstanceAdmin(userId: string): Promise<void>;
  demoteInstanceAdmin(userId: string): Promise<CompanyMembership | null>;

  // User company access operations
  listUserCompanyAccess(userId: string): Promise<CompanyMembership[]>;
  setUserCompanyAccess(userId: string, companyIds: string[]): Promise<CompanyMembership[]>;

  // Agent API key operations
  createAgentApiKey(agentId: string, companyId: string, name: string): Promise<{ id: string; token: string; createdAt: Date }>;
  hasAgentApiKey(agentId: string): Promise<boolean>;
}
