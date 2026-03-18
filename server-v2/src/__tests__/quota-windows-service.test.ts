import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

// The fetchAllQuotaWindows function internally imports listServerAdapters
// via a relative path from the old server package. We need to mock that
// internal path, which resolves to the adapters/registry.js file.
vi.mock('../../../server/src/adapters/registry.js', () => ({
  listServerAdapters: vi.fn(),
}));

import { listServerAdapters } from '@paperclipai/server/adapters';
import { fetchAllQuotaWindows } from '@paperclipai/server/services/quota-windows';

describe('fetchAllQuotaWindows', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('returns adapter results without waiting for a slower provider to finish forever', async () => {
    vi.mocked(listServerAdapters).mockReturnValue([
      {
        type: 'codex_local',
        getQuotaWindows: vi.fn().mockResolvedValue({
          provider: 'openai',
          source: 'codex-rpc',
          ok: true,
          windows: [{ label: '5h limit', usedPercent: 2, resetsAt: null, valueLabel: null, detail: null }],
        }),
      },
      {
        type: 'claude_local',
        getQuotaWindows: vi.fn(() => new Promise(() => {})),
      },
    ] as never);

    const promise = fetchAllQuotaWindows();
    await vi.advanceTimersByTimeAsync(20_001);
    const results = await promise;

    expect(results).toEqual([
      {
        provider: 'openai',
        source: 'codex-rpc',
        ok: true,
        windows: [{ label: '5h limit', usedPercent: 2, resetsAt: null, valueLabel: null, detail: null }],
      },
      {
        provider: 'anthropic',
        ok: false,
        error: 'quota polling timed out after 20s',
        windows: [],
      },
    ]);
  });
});
