import { describe, expect, it, vi } from 'vitest';
import { NotFoundException, ConflictException } from '@nestjs/common';

// Mock old server secret service and provider registry before importing SecretsService
const mockSecretSvc = vi.hoisted(() => ({
  list: vi.fn().mockResolvedValue([]),
  getById: vi.fn().mockResolvedValue(null),
  create: vi.fn(),
  rotate: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  normalizeAdapterConfigForPersistence: vi.fn(),
  resolveAdapterConfigForRuntime: vi.fn(),
}));

const mockListProviders = vi.hoisted(() => vi.fn().mockReturnValue([
  { id: 'local_encrypted', name: 'Local Encrypted' },
]));

vi.mock('@paperclipai/server/services/secrets', () => ({
  secretService: vi.fn(() => mockSecretSvc),
}));

vi.mock('@paperclipai/server/secrets/provider-registry', () => ({
  listSecretProviders: mockListProviders,
}));

import { SecretsService } from '../modules/secrets/secrets.service.js';

function createService() {
  const mockDb = {} as any;
  return new SecretsService(mockDb);
}

const boardActor = { type: 'board' as const, userId: 'board-user', source: 'local_implicit' as const };

describe('SecretsService', () => {
  it('lists secret providers', () => {
    const service = createService();
    const providers = service.listProviders();
    expect(mockListProviders).toHaveBeenCalled();
    expect(providers).toEqual([{ id: 'local_encrypted', name: 'Local Encrypted' }]);
  });

  it('lists secrets for a company', async () => {
    const service = createService();
    await service.list('company-1');
    expect(mockSecretSvc.list).toHaveBeenCalledWith('company-1');
  });

  it('creates a secret with default provider', async () => {
    const service = createService();
    mockSecretSvc.create.mockResolvedValue({ id: 'secret-1', name: 'API_KEY' });

    const result = await service.create(
      'company-1',
      { name: 'API_KEY', value: 'secret-value' } as any,
      boardActor as any,
    );

    expect(mockSecretSvc.create).toHaveBeenCalledWith(
      'company-1',
      expect.objectContaining({ name: 'API_KEY', provider: 'local_encrypted', value: 'secret-value' }),
      { userId: 'board-user', agentId: null },
    );
    expect(result).toMatchObject({ id: 'secret-1' });
  });

  it('throws ConflictException when create returns 409', async () => {
    const service = createService();
    const err = Object.assign(new Error('Duplicate name'), { statusCode: 409 });
    mockSecretSvc.create.mockRejectedValue(err);

    await expect(
      service.create('company-1', { name: 'DUPE', value: 'v' } as any, boardActor as any),
    ).rejects.toThrow(ConflictException);
  });

  it('throws NotFoundException when rotating a non-existent secret', async () => {
    const service = createService();
    mockSecretSvc.getById.mockResolvedValue(null);

    await expect(
      service.rotate('no-such-id', { value: 'new' } as any, boardActor as any),
    ).rejects.toThrow(NotFoundException);
  });

  it('rotates an existing secret', async () => {
    const service = createService();
    mockSecretSvc.getById.mockResolvedValue({ id: 'secret-1', companyId: 'company-1' });
    mockSecretSvc.rotate.mockResolvedValue({ id: 'secret-1', rotatedAt: new Date() });

    const result = await service.rotate('secret-1', { value: 'new-value' } as any, boardActor as any);

    expect(mockSecretSvc.rotate).toHaveBeenCalledWith(
      'secret-1',
      { value: 'new-value', externalRef: undefined },
      { userId: 'board-user', agentId: null },
    );
    expect(result).toMatchObject({ id: 'secret-1' });
  });

  it('throws NotFoundException when removing a non-existent secret', async () => {
    const service = createService();
    mockSecretSvc.getById.mockResolvedValue(null);

    await expect(service.remove('no-such-id')).rejects.toThrow(NotFoundException);
  });

  it('removes an existing secret', async () => {
    const service = createService();
    mockSecretSvc.getById.mockResolvedValue({ id: 'secret-1', companyId: 'company-1' });
    mockSecretSvc.remove.mockResolvedValue({ id: 'secret-1' });

    const result = await service.remove('secret-1');
    expect(mockSecretSvc.remove).toHaveBeenCalledWith('secret-1');
    expect(result).toMatchObject({ id: 'secret-1' });
  });
});
