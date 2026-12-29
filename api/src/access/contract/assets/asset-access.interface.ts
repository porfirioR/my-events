import { AssetAccessModel } from './asset-access.model';
import { SaveAssetAccessRequest } from './save-asset-access-request';

export interface IAssetAccessService {
  create(request: SaveAssetAccessRequest): Promise<AssetAccessModel>;
  getById(id: number, userId: number): Promise<AssetAccessModel>;
  getAll(userId: number): Promise<AssetAccessModel[]>;
  update(request: SaveAssetAccessRequest): Promise<AssetAccessModel>;
  delete(id: number, userId: number): Promise<void>;
}
