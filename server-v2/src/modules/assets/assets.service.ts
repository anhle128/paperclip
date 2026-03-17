import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Readable } from 'node:stream';

import { ASSET_REPO, type IAssetRepository } from '../../core/ports/asset.repository.js';
import { STORAGE_SERVICE, type StorageService } from '../../infrastructure/storage/index.js';
import type { Asset } from '../../core/entities/asset.entity.js';

export interface AssetUploadInput {
  companyId: string;
  namespace: string;
  originalFilename: string | null;
  contentType: string;
  body: Buffer;
  createdByAgentId: string | null;
  createdByUserId: string | null;
}

export interface AssetContentResult {
  asset: Asset;
  stream: Readable;
  contentType: string;
  contentLength: number;
}

@Injectable()
export class AssetsService {
  constructor(
    @Inject(ASSET_REPO) private readonly assetRepo: IAssetRepository,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
  ) {}

  async upload(input: AssetUploadInput): Promise<Asset> {
    const stored = await this.storage.putFile({
      companyId: input.companyId,
      namespace: input.namespace,
      originalFilename: input.originalFilename,
      contentType: input.contentType,
      body: input.body,
    });

    return this.assetRepo.create({
      companyId: input.companyId,
      provider: stored.provider,
      objectKey: stored.objectKey,
      contentType: stored.contentType,
      byteSize: stored.byteSize,
      sha256: stored.sha256,
      originalFilename: stored.originalFilename,
      createdByAgentId: input.createdByAgentId,
      createdByUserId: input.createdByUserId,
    });
  }

  async getContent(assetId: string): Promise<AssetContentResult> {
    const asset = await this.assetRepo.findById(assetId);
    if (!asset) throw new NotFoundException('Asset not found');

    const object = await this.storage.getObject(asset.companyId, asset.objectKey);
    const contentType = asset.contentType || object.contentType || 'application/octet-stream';
    const contentLength = asset.byteSize || object.contentLength || 0;

    return { asset, stream: object.stream, contentType, contentLength };
  }

  async getById(id: string): Promise<Asset | null> {
    return this.assetRepo.findById(id);
  }
}
