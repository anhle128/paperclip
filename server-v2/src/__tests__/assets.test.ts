import { describe, expect, it, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';

import { AssetsService, type AssetUploadInput } from '../modules/assets/assets.service.js';
import type { IAssetRepository } from '../core/ports/asset.repository.js';

function createMockAsset(overrides: Record<string, unknown> = {}) {
  const now = new Date('2026-01-01T00:00:00.000Z');
  return {
    id: 'asset-1',
    companyId: 'company-1',
    provider: 'local_disk',
    objectKey: 'assets/goals/logo.png',
    contentType: 'image/png',
    byteSize: 40,
    sha256: 'sha256-sample',
    originalFilename: 'logo.png',
    createdByAgentId: null,
    createdByUserId: 'user-1',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createMockRepo(): IAssetRepository {
  return {
    findByCompany: vi.fn().mockResolvedValue([]),
    findById: vi.fn().mockResolvedValue(null),
    create: vi.fn().mockImplementation(async (data) => ({
      id: 'asset-1',
      createdAt: new Date(),
      updatedAt: new Date(),
      ...data,
    })),
    delete: vi.fn().mockResolvedValue(true),
  };
}

function createMockStorage() {
  return {
    provider: 'local_disk' as const,
    putFile: vi.fn().mockImplementation(async (input: { companyId: string; namespace: string; originalFilename: string | null; contentType: string; body: Buffer }) => ({
      provider: 'local_disk' as const,
      objectKey: `${input.namespace}/${input.originalFilename ?? 'upload'}`,
      contentType: input.contentType,
      byteSize: input.body.length,
      sha256: 'sha256-sample',
      originalFilename: input.originalFilename,
    })),
    getObject: vi.fn(),
    headObject: vi.fn(),
    deleteObject: vi.fn(),
  };
}

describe('AssetsService', () => {
  it('uploads a file via storage and creates an asset record', async () => {
    const repo = createMockRepo();
    const storage = createMockStorage();
    const service = new AssetsService(repo, storage as any);

    const input: AssetUploadInput = {
      companyId: 'company-1',
      namespace: 'assets/goals',
      originalFilename: 'logo.png',
      contentType: 'image/png',
      body: Buffer.from('png-data'),
      createdByAgentId: null,
      createdByUserId: 'user-1',
    };

    const result = await service.upload(input);

    expect(storage.putFile).toHaveBeenCalledWith({
      companyId: 'company-1',
      namespace: 'assets/goals',
      originalFilename: 'logo.png',
      contentType: 'image/png',
      body: expect.any(Buffer),
    });
    expect(repo.create).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ companyId: 'company-1', contentType: 'image/png' });
  });

  it('throws NotFoundException when getting content for non-existent asset', async () => {
    const repo = createMockRepo();
    const storage = createMockStorage();
    const service = new AssetsService(repo, storage as any);

    await expect(service.getContent('non-existent')).rejects.toThrow(NotFoundException);
  });

  it('returns asset content with stream when asset exists', async () => {
    const repo = createMockRepo();
    const storage = createMockStorage();
    const asset = createMockAsset();
    (repo.findById as ReturnType<typeof vi.fn>).mockResolvedValue(asset);
    const mockStream = { pipe: vi.fn(), on: vi.fn() };
    storage.getObject.mockResolvedValue({
      stream: mockStream,
      contentType: 'image/png',
      contentLength: 40,
    });

    const service = new AssetsService(repo, storage as any);
    const result = await service.getContent('asset-1');

    expect(result.asset).toEqual(asset);
    expect(result.contentType).toBe('image/png');
    expect(result.contentLength).toBe(40);
  });
});
