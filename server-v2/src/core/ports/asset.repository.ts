import type { Asset } from '../entities/asset.entity.js';

export const ASSET_REPO = Symbol('ASSET_REPO');

export interface IAssetRepository {
  findByCompany(companyId: string): Promise<Asset[]>;
  findById(id: string): Promise<Asset | null>;
  create(data: Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>): Promise<Asset>;
  delete(id: string): Promise<boolean>;
}
