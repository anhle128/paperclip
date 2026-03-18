import { beforeEach, describe, expect, it, vi } from "vitest";
import { InviteService } from "../modules/access/services/invite.service.js";
import type { IAccessRepository } from "../core/ports/access.repository.js";

/**
 * Adapted from old server Express integration test.
 * Tests NestJS InviteService.createInvite for openclaw invite-prompt route behavior:
 * - Creates invite with allowedJoinTypes='agent'
 * - Returns response with token and onboarding text path
 * - Handles agent message normalization
 */

function createMockRepo(): IAccessRepository {
  return {
    createInvite: vi.fn().mockImplementation(async (data) => ({
      id: "invite-1",
      companyId: data.companyId,
      inviteType: data.inviteType,
      allowedJoinTypes: data.allowedJoinTypes,
      defaultsPayload: data.defaultsPayload ?? null,
      expiresAt: new Date("2026-03-07T00:10:00.000Z"),
      invitedByUserId: null,
      tokenHash: data.tokenHash,
      revokedAt: null,
      acceptedAt: null,
      createdAt: new Date("2026-03-07T00:00:00.000Z"),
      updatedAt: new Date("2026-03-07T00:00:00.000Z"),
    })),
    findInviteByTokenHash: vi.fn(),
    findInviteById: vi.fn(),
    markInviteAccepted: vi.fn(),
    revokeInvite: vi.fn(),
    listCompanyInvites: vi.fn(),
    findMembership: vi.fn(),
    listMembers: vi.fn(),
    ensureMembership: vi.fn(),
    removeMembership: vi.fn(),
    hasPermission: vi.fn(),
    canUser: vi.fn(),
    findJoinRequestByClaimHash: vi.fn(),
    createJoinRequest: vi.fn(),
    updateJoinRequestStatus: vi.fn(),
    listPendingJoinRequests: vi.fn(),
    findJoinRequestById: vi.fn(),
  } as unknown as IAccessRepository;
}

describe("openclaw invite-prompt (NestJS InviteService)", () => {
  let service: InviteService;
  let repo: IAccessRepository;

  beforeEach(() => {
    repo = createMockRepo();
    service = new InviteService(
      repo,
      { deploymentMode: "local_trusted", deploymentExposure: "private" } as any,
    );
  });

  it("creates an agent-only invite matching openclaw invite-prompt route", async () => {
    const result = await service.createInvite({
      companyId: "company-1",
      allowedJoinTypes: "agent",
      defaultsPayload: null,
      agentMessage: "Join and configure OpenClaw gateway.",
      invitedByUserId: null,
      baseUrl: "http://localhost:3100",
    });

    expect(result.response.allowedJoinTypes).toBe("agent");
    expect(typeof result.token).toBe("string");
    expect(result.response.onboardingTextPath).toContain("/api/invites/");
    expect((repo.createInvite as any).mock.calls[0][0].allowedJoinTypes).toBe("agent");
  });

  it("creates invite with board caller (invitedByUserId set)", async () => {
    const result = await service.createInvite({
      companyId: "company-1",
      allowedJoinTypes: "agent",
      defaultsPayload: null,
      agentMessage: null,
      invitedByUserId: "user-1",
      baseUrl: "http://localhost:3100",
    });

    expect(result.response.allowedJoinTypes).toBe("agent");
    expect(typeof result.token).toBe("string");
    expect((repo.createInvite as any).mock.calls[0][0].invitedByUserId).toBe("user-1");
  });

  it("normalizes blank agent message to null", async () => {
    const result = await service.createInvite({
      companyId: "company-1",
      allowedJoinTypes: "agent",
      defaultsPayload: null,
      agentMessage: "   ",
      invitedByUserId: null,
      baseUrl: "http://localhost:3100",
    });

    expect(typeof result.token).toBe("string");
    // Blank agent message should result in null defaultsPayload (no agentMessage field)
    const insertCall = (repo.createInvite as any).mock.calls[0][0];
    expect(insertCall.defaultsPayload?.agentMessage ?? null).toBeNull();
  });

  it("returns response with invite URL and onboarding paths", async () => {
    const result = await service.createInvite({
      companyId: "company-1",
      allowedJoinTypes: "agent",
      defaultsPayload: null,
      agentMessage: null,
      invitedByUserId: null,
      baseUrl: "http://localhost:3100",
    });

    expect(result.response.inviteUrl).toContain("/invite/");
    expect(result.response.onboardingTextPath).toBeDefined();
    expect(result.invite.id).toBe("invite-1");
  });
});
