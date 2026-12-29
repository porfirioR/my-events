import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ASSET_TOKENS } from '../../utility/constants/injection-tokens.const';
import { AssetAccessModel, IAssetAccessService, SaveAssetAccessRequest } from '../../access/contract/assets';
import { AssetModel, SaveAssetRequest } from '../models/assets';
import { AssetType, AssetValuationMethod } from '../../utility/enums';
import { AssetValueHelper } from '../../utility/helpers';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Bienes no financieros (#308): auto, casa, terreno… Suman al patrimonio como no líquidos
@Injectable()
export class AssetManagerService {
  constructor(
    @Inject(ASSET_TOKENS.ACCESS_SERVICE)
    private readonly assetAccessService: IAssetAccessService,
  ) {}

  public getAll = async (userId: number, today: string): Promise<AssetModel[]> => {
    const assets = await this.assetAccessService.getAll(userId);
    return assets.map(asset => this.toModel(asset, today));
  };

  public getById = async (id: number, userId: number, today: string): Promise<AssetModel> =>
    this.toModel(await this.assetAccessService.getById(id, userId), today);

  public create = async (request: SaveAssetRequest, today: string): Promise<AssetModel> => {
    const asset = await this.assetAccessService.create(this.toAccessRequest(request));
    return this.toModel(asset, today);
  };

  public update = async (request: SaveAssetRequest, today: string): Promise<AssetModel> => {
    if (request.id === null) throw new BadRequestException('Asset id is required');
    const asset = await this.assetAccessService.update(this.toAccessRequest(request));
    return this.toModel(asset, today);
  };

  public delete = async (id: number, userId: number): Promise<void> => {
    await this.assetAccessService.delete(id, userId);
  };

  // Valida y limpia: el método elige qué dato de valor se guarda (el otro queda en null)
  private toAccessRequest = (request: SaveAssetRequest): SaveAssetAccessRequest => {
    const name = request.name?.trim();
    if (!name) throw new BadRequestException('Name is required');
    if (name.length > 100) throw new BadRequestException('Name is too long');
    if (!Object.values(AssetType).includes(request.assetType)) throw new BadRequestException(`Invalid asset type ${request.assetType}`);
    if (!Object.values(AssetValuationMethod).includes(request.valuationMethod)) {
      throw new BadRequestException(`Invalid valuation method ${request.valuationMethod}`);
    }
    if (!Number.isInteger(request.currencyId) || request.currencyId < 1) throw new BadRequestException('Invalid currency');
    this.validateDate(request.purchaseDate, 'purchaseDate');
    this.validateAmount(request.purchasePrice, 'purchasePrice', false);

    const isManual = request.valuationMethod === AssetValuationMethod.Manual;
    if (isManual) this.validateAmount(request.currentValue, 'currentValue', true);
    else {
      const rate = request.annualDepreciationPercentage;
      if (rate === null || !Number.isFinite(rate) || rate < 0 || rate > 100) {
        throw new BadRequestException('The annual depreciation must be between 0 and 100');
      }
    }

    if (request.soldDate !== null) {
      this.validateDate(request.soldDate, 'soldDate');
      if (request.soldDate < request.purchaseDate) throw new BadRequestException('The sale date must be after the purchase date');
      if (request.salePrice !== null) this.validateAmount(request.salePrice, 'salePrice', true);
    }

    return new SaveAssetAccessRequest(
      request.id,
      request.userId,
      request.currencyId,
      name,
      request.assetType,
      request.purchaseDate,
      request.purchasePrice,
      request.valuationMethod,
      isManual ? request.currentValue : null,
      isManual ? null : Math.round(request.annualDepreciationPercentage! * 100) / 100,
      request.soldDate,
      request.soldDate === null ? null : request.salePrice,
      request.notes?.trim() || null,
    );
  };

  private validateDate = (value: string | null, field: string): void => {
    if (!value || !DATE_PATTERN.test(value) || Number.isNaN(new Date(`${value}T00:00:00Z`).getTime())) {
      throw new BadRequestException(`Invalid ${field}, expected YYYY-MM-DD`);
    }
  };

  // Montos enteros como el resto de la app; el valor estimado y la venta pueden ser 0
  private validateAmount = (value: number | null, field: string, allowZero: boolean): void => {
    if (value === null || !Number.isInteger(value) || value < 0 || (!allowZero && value === 0)) {
      throw new BadRequestException(`${field} must be a ${allowZero ? 'non-negative' : 'positive'} whole amount`);
    }
  };

  private toModel = (asset: AssetAccessModel, today: string): AssetModel => {
    const value = AssetValueHelper.valueAt(asset, today) ?? 0;
    // Vendido: la diferencia es contra lo que se cobró (si se cargó); si no, contra el valor al vender
    const reference = asset.soldDate !== null
      ? asset.salePrice ?? AssetValueHelper.valueAt({ ...asset, soldDate: null }, asset.soldDate) ?? 0
      : value;
    return new AssetModel(
      asset.id,
      asset.currencyId,
      asset.name,
      asset.assetType,
      asset.purchaseDate,
      asset.purchasePrice,
      asset.valuationMethod,
      asset.currentValue,
      asset.annualDepreciationPercentage,
      asset.soldDate,
      asset.salePrice,
      asset.notes,
      value,
      reference - asset.purchasePrice,
    );
  };
}
