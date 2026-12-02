import { Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { DatabaseColumns, TableEnum } from '../../../utility/enums';
import { BaseAccessService, DbContextService } from '.';
import {
  CreateSavingsDepositAccessRequest,
  ISavingsDepositAccessService,
  SavingsDepositAccessModel,
} from '../../contract/savings';
import { SavingsDepositEntity } from '../entities';

// Supabase devuelve como máximo 1000 filas por consulta
const PAGE_SIZE = 1000;

@Injectable()
export class SavingsDepositAccessService
  extends BaseAccessService
  implements ISavingsDepositAccessService
{
  constructor(dbContextService: DbContextService) {
    super(dbContextService);
  }

  public create = async (accessRequest: CreateSavingsDepositAccessRequest): Promise<SavingsDepositAccessModel> => {
    const entity = this.mapAccessRequestToEntity(accessRequest);
    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsDeposits)
      .insert(entity)
      .select()
      .single<SavingsDepositEntity>();

    if (error) throw new InternalServerErrorException(error.message);
    return this.mapEntityToAccessModel(data);
  };

  public getById = async (id: number): Promise<SavingsDepositAccessModel> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsDeposits)
      .select(DatabaseColumns.All)
      .eq(DatabaseColumns.EntityId, id)
      .single<SavingsDepositEntity>();

    if (error) {
      if (error.code === 'PGRST116') throw new NotFoundException(`Savings deposit with id ${id} not found`);
      throw new InternalServerErrorException(error.message);
    }
    return this.mapEntityToAccessModel(data);
  };

  public getBySavingsGoalId = async (savingsGoalId: number): Promise<SavingsDepositAccessModel[]> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsDeposits)
      .select(DatabaseColumns.All)
      .eq(DatabaseColumns.SavingsGoalId, savingsGoalId)
      .order(DatabaseColumns.DepositDate, { ascending: false });

    if (error) throw new InternalServerErrorException(error.message);
    return data?.map(this.mapEntityToAccessModel) || [];
  };

  public getBySavingsGoalIds = async (savingsGoalIds: number[]): Promise<SavingsDepositAccessModel[]> => {
    if (savingsGoalIds.length === 0) return [];
    const result: SavingsDepositAccessModel[] = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await this.dbContext
        .from(TableEnum.SavingsDeposits)
        .select(DatabaseColumns.All)
        .in(DatabaseColumns.SavingsGoalId, savingsGoalIds)
        .order(DatabaseColumns.EntityId, { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      if (error) throw new InternalServerErrorException(error.message);
      result.push(...(data ?? []).map(this.mapEntityToAccessModel));
      if (!data || data.length < PAGE_SIZE) return result;
    }
  };

  public getByInstallmentId = async (installmentId: number): Promise<SavingsDepositAccessModel[]> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsDeposits)
      .select(DatabaseColumns.All)
      .eq(DatabaseColumns.InstallmentId, installmentId)
      .order(DatabaseColumns.DepositDate, { ascending: false });

    if (error) throw new InternalServerErrorException(error.message);
    return data?.map(this.mapEntityToAccessModel) || [];
  };

  public getFreeFormDeposits = async (savingsGoalId: number): Promise<SavingsDepositAccessModel[]> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsDeposits)
      .select(DatabaseColumns.All)
      .eq(DatabaseColumns.SavingsGoalId, savingsGoalId)
      .is(DatabaseColumns.InstallmentId, null)
      .order(DatabaseColumns.DepositDate, { ascending: false });

    if (error) throw new InternalServerErrorException(error.message);
    return data?.map(this.mapEntityToAccessModel) || [];
  };

  public getTotalDepositedAmount = async (savingsGoalId: number): Promise<number> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsDeposits)
      .select(DatabaseColumns.Amount)
      .eq(DatabaseColumns.SavingsGoalId, savingsGoalId);

    if (error) throw new InternalServerErrorException(error.message);

    const total = data?.reduce((sum, deposit) => sum + deposit.amount, 0) || 0;
    return total;
  };

  public delete = async (id: number): Promise<void> => {
    const { error } = await this.dbContext
      .from(TableEnum.SavingsDeposits)
      .delete()
      .eq(DatabaseColumns.EntityId, id);

    if (error) throw new InternalServerErrorException(error.message);
  };

  // Mappers privados
  private mapEntityToAccessModel = (
    entity: SavingsDepositEntity
  ): SavingsDepositAccessModel => new SavingsDepositAccessModel(
    entity.id,
    entity.savingsgoalid,
    entity.amount,
    new Date(entity.depositdate),
    entity.installmentid ?? null,
    entity.description ?? null,
    entity.movementtype ?? 1,
    entity.accountid ?? null,
  );

  private mapAccessRequestToEntity = (
    accessRequest: CreateSavingsDepositAccessRequest
  ): SavingsDepositEntity => new SavingsDepositEntity(
    accessRequest.savingsGoalId,
    accessRequest.amount,
    accessRequest.depositDate,
    accessRequest.installmentId,
    accessRequest.description,
    accessRequest.movementType ?? 1,
    accessRequest.accountId ?? null,
  );
}