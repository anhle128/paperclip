import { describe, expect, it, vi } from 'vitest';

/**
 * Contract snapshot test — verifies the GET companies/:companyId/org
 * response shape matches the old Express server's output exactly.
 *
 * Old server response shape (server/src/routes/agents.ts → toLeanOrgNode):
 * Array<{
 *   id: string,
 *   name: string,
 *   role: string,
 *   status: string,
 *   reports: Array<...recursive>,
 * }>
 */

// Mock agentService bridge before importing the service
vi.mock('@paperclipai/server/services/agents', () => ({
  agentService: () => ({
    orgForCompany: vi.fn().mockResolvedValue([
      {
        id: 'agent-ceo',
        name: 'CEO Bot',
        role: 'ceo',
        status: 'active',
        reportsTo: null,
        adapterType: 'claude_local',
        title: 'Chief Executive',
        reports: [
          {
            id: 'agent-dev',
            name: 'Dev Bot',
            role: 'ic',
            status: 'active',
            reportsTo: 'agent-ceo',
            adapterType: 'claude_local',
            title: 'Developer',
            reports: [],
          },
          {
            id: 'agent-qa',
            name: 'QA Bot',
            role: 'ic',
            status: 'paused',
            reportsTo: 'agent-ceo',
            adapterType: 'codex_local',
            title: 'Tester',
            reports: [],
          },
        ],
      },
    ]),
  }),
}));

const { AgentsOrgSchedulerService } = await import(
  '../modules/agents/agents-org-scheduler.service.js'
);

const fakeDb = {} as never;

describe('Contract: GET companies/:companyId/org', () => {
  it('response shape matches old server contract (snapshot)', async () => {
    const service = new AgentsOrgSchedulerService(fakeDb);

    const result = await service.getOrgChart('company-1');

    expect(result).toMatchSnapshot();
  });

  it('returns an array of org nodes', async () => {
    const service = new AgentsOrgSchedulerService(fakeDb);

    const result = await service.getOrgChart('company-1');

    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBeGreaterThan(0);
  });

  it('each node has exact old-server keys: id, name, role, status, reports', async () => {
    const service = new AgentsOrgSchedulerService(fakeDb);

    const result = await service.getOrgChart('company-1');

    for (const node of result) {
      expect(Object.keys(node).sort()).toEqual(['id', 'name', 'reports', 'role', 'status']);
    }
  });

  it('node values are strings except reports which is an array', async () => {
    const service = new AgentsOrgSchedulerService(fakeDb);

    const result = await service.getOrgChart('company-1');

    for (const node of result) {
      expect(typeof node.id).toBe('string');
      expect(typeof node.name).toBe('string');
      expect(typeof node.role).toBe('string');
      expect(typeof node.status).toBe('string');
      expect(Array.isArray(node.reports)).toBe(true);
    }
  });

  it('toLeanOrgNode strips extra fields from old server agent rows', async () => {
    const service = new AgentsOrgSchedulerService(fakeDb);

    const result = await service.getOrgChart('company-1');

    // Root node (CEO) should have reports containing dev and qa
    const root = result.find((n: Record<string, unknown>) => n.id === 'agent-ceo');
    expect(root).toBeDefined();
    // toLeanOrgNode should NOT include adapterType, reportsTo, title — only id, name, role, status, reports
    expect(root).not.toHaveProperty('adapterType');
    expect(root).not.toHaveProperty('reportsTo');
    expect(root).not.toHaveProperty('title');
  });

  it('nested reports follow the same shape recursively', async () => {
    const service = new AgentsOrgSchedulerService(fakeDb);

    const result = await service.getOrgChart('company-1');

    // CEO's reports should contain dev and qa nodes
    const root = result.find((n: Record<string, unknown>) => n.id === 'agent-ceo');
    expect(root).toBeDefined();
    const reports = root!.reports as Record<string, unknown>[];
    expect(reports.length).toBe(2);

    for (const child of reports) {
      expect(Object.keys(child).sort()).toEqual(['id', 'name', 'reports', 'role', 'status']);
      expect(typeof child.id).toBe('string');
      expect(Array.isArray(child.reports)).toBe(true);
    }
  });
});
