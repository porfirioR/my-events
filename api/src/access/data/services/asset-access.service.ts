import { ConflictException, Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { PostgrestError } from '@supabase/supabase-js';
import { BaseAccessService } from './base-access.service';
import { DbContextService } from './db-context.service';
import { DatabaseColumns, TableEnum } from '../../../utility/enums';
import { AssetAccessModel, IAssetAccessService, SaveAssetAccessRequest } from '../../contract/assets';
import { AssetEntity } from '../entities/asset.entity';

// Bienes no financieros del usuario (#308)
@Injectable()
export class AssetAccessService extends BaseAccessService implements IAssetAccessService {
  constructor(dbContextService: DbContextService) {
    super(dbContextService);
  }

  public create = async (request: SaveAssetAccessRequest): Promise<AssetAccessModel> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.Assets)
      .insert({ userid: request.userId, ...this.toColumns(request) })
      .select()
      .single<AssetEntity>();

    if (error) throw this.mapWriteError(error);
    return this.mapEntityToModel(data);
  };

  public getById = async (id: number, userId: number): Promise<AssetAccessModel> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.Assets)
      .select(DatabaseColumns.All)
      .eq(DatabaseColumns.EntityId, id)
      .eq(DatabaseColumns.UserId, userId)
      .single<AssetEntity>();

    if (error) {
      if (error.code === 'PGRST116') throw new NotFoundException(`Asset with id ${id} not found`);
      throw new InternalServerErrorException(error.message);
    }
    return this.mapEntityToModel(data);
  };

  public getAll = async (userId: number): Promise<AssetAccessModel[]> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.Assets)
      .select(DatabaseColumns.All)
      .eq(DatabaseColumns.UserId, userId)
      .order(DatabaseColumns.EntityId, { ascending: true });

    if (error) throw new InternalServerErrorException(error.message);
    return ((data as AssetEntity[]) ?? []).map(this.mapEntityToModel);
  };

  public update = async (request: SaveAssetAccessRequest): Promise<AssetAccessModel> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.Assets)
      .update({ ...this.toColumns(request), dateupdated: new Date().toISOString() })
      .eq(DatabaseColumns.EntityId, request.id)
      .eq(DatabaseColumns.UserId, request.userId)
      .select()
      .single<AssetEntity>();

    if (error) {
      if (error.code === 'PGRST116') throw new NotFoundException(`Asset with id ${request.id} not found`);
      throw this.mapWriteError(error);
    }
    return this.mapEntityToModel(data);
  };

  public delete = async (id: number, userId: number): Promise<void> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.Assets)
      .delete()
      .eq(DatabaseColumns.EntityId, id)
      .eq(DatabaseColumns.UserId, userId)
      .select(DatabaseColumns.EntityId);

    if (error) throw this.mapWriteError(error);
    if (!data?.length) throw new NotFoundException(`Asset with id ${id} not found`);
  };

  private toColumns = (request: SaveAssetAccessRequest) => ({
    currencyid: request.currencyId,
    name: request.name,
    assettype: request.assetType,
    purchasedate: request.purchaseDate,
    purchaseprice: request.purchasePrice,
    valuationmethod: request.valuationMethod,
    currentvalue: request.currentValue,
    annualdepreciationpercentage: request.annualDepreciationPercentage,
    solddate: request.soldDate,
    saleprice: request.salePrice,
    notes: request.notes,
  });

  private mapWriteError = (error: PostgrestError): Error => {
    if (error.code === '23503') return new ConflictException('The currency does not exist');
    if (error.code === '23514') return new ConflictException('The asset data is not valid');
    return new InternalServerErrorException(error.message);
  };

  private toNumber = (value: number | string | null): number | null => (value === null ? null : Number(value));

  private mapEntityToModel = (entity: AssetEntity): AssetAccessModel =>
    new AssetAccessModel(
      entity.id,
      entity.userid,
      entity.currencyid,
      entity.name,
      entity.assettype,
      entity.purchasedate,
      Number(entity.purchaseprice),
      entity.valuationmethod,
      this.toNumber(entity.currentvalue),
      this.toNumber(entity.annualdepreciationpercentage),
      entity.solddate,
      this.toNumber(entity.saleprice),
      entity.notes,
    );
}
