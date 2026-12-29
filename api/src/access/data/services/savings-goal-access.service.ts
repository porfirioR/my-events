
import { BadRequestException, Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { DatabaseColumns, TableEnum } from '../../../utility/enums';
import { BaseAccessService, DbContextService } from '.';
import {
  CreateSavingsGoalAccessRequest,
  ISavingsGoalAccessService,
  SavingsGoalAccessModel,
  UpdateSavingsGoalAccessRequest,
} from '../../contract/savings';
import { SavingsGoalEntity } from '../entities';

@Injectable()
export class SavingsGoalAccessService extends BaseAccessService implements ISavingsGoalAccessService
{
  constructor(dbContextService: DbContextService) {
    super(dbContextService);
  }

  public create = async (accessRequest: CreateSavingsGoalAccessRequest): Promise<SavingsGoalAccessModel> => {
    const entity = this.mapAccessRequestToEntity(accessRequest);
    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsGoals)
      .insert(entity)
      .select()
      .single<SavingsGoalEntity>();

    if (error) throw new InternalServerErrorException(error.message);
    return this.mapEntityToAccessModel(data);
  };

  public getById = async (id: number, userId: number): Promise<SavingsGoalAccessModel> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsGoals)
      .select(DatabaseColumns.All)
      .eq(DatabaseColumns.EntityId, id)
      .eq(DatabaseColumns.UserId, userId)
      .single<SavingsGoalEntity>();

    if (error) {
      if (error.code === 'PGRST116') throw new NotFoundException(`Savings goal with id ${id} not found`);
      throw new InternalServerErrorException(error.message);
    }

    const paidCount = await this.getPaidInstallmentsCount(id);
    return this.mapEntityToAccessModel(data, paidCount);
  };

  public getAll = async (userId: number): Promise<SavingsGoalAccessModel[]> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsGoals)
      .select(DatabaseColumns.All)
      .eq(DatabaseColumns.UserId, userId)
      .order(DatabaseColumns.DateCreated, { ascending: false });

    if (error) throw new InternalServerErrorException(error.message);
    if (!data?.length) return [];

    const goalIds = data.map(g => g.id);
    const paidCountMap = await this.getPaidInstallmentsCountMap(goalIds);

    return data.map(entity =>
      this.mapEntityToAccessModel(entity, paidCountMap.get(entity.id) ?? 0)
    );
  };

  public getByStatus = async (userId: number, statusId: number): Promise<SavingsGoalAccessModel[]> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsGoals)
      .select(DatabaseColumns.All)
      .eq(DatabaseColumns.UserId, userId)
      .eq('statusid', statusId)
      .order(DatabaseColumns.DateCreated, { ascending: false });

    if (error) throw new InternalServerErrorException(error.message);
    return data?.map(this.mapEntityToAccessModel) || [];
  };

  public update = async (accessRequest: UpdateSavingsGoalAccessRequest): Promise<SavingsGoalAccessModel> => {
    const entity = this.mapUpdateRequestToEntity(accessRequest);
    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsGoals)
      .update(entity)
      .eq(DatabaseColumns.EntityId, accessRequest.id)
      .eq(DatabaseColumns.UserId, accessRequest.userId)
      .select()
      .single<SavingsGoalEntity>();
    if (error) {
      if (error.code === '23514') {
        if (error.message.includes('check_current_not_exceed_target')) {
          //todo: add currency format
          throw new BadRequestException(`Current Amount (${entity.currentamount}) can't exceed Target Amount (${entity.targetamount}).`);
        }
        throw new BadRequestException(error.details);
      }
      throw new InternalServerErrorException(error.message);
    };

    return this.mapEntityToAccessModel(data);
  };

  public updateCurrentAmount = async (
    id: number,
    userId: number,
    newAmount: number,
  ): Promise<SavingsGoalAccessModel> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsGoals)
      .update({ 
        currentamount: newAmount,
        dateupdated: new Date().toISOString(),
      })
      .eq(DatabaseColumns.EntityId, id)
      .eq(DatabaseColumns.UserId, userId)
      .select()
      .single<SavingsGoalEntity>();

    if (error) throw new InternalServerErrorException(error.message);
    return this.mapEntityToAccessModel(data);
  };

  public updateStatus = async (
    id: number,
    userId: number,
    statusId: number,
  ): Promise<SavingsGoalAccessModel> => {
    const updateData: any = { 
      statusid: statusId,
      dateupdated: new Date().toISOString(),
    };

    // Si el estado es "Completed" (2), agregar fecha de completado
    if (statusId === 2) {
      updateData.completeddate = new Date().toISOString();
    }

    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsGoals)
      .update(updateData)
      .eq(DatabaseColumns.EntityId, id)
      .eq(DatabaseColumns.UserId, userId)
      .select()
      .single<SavingsGoalEntity>();

    if (error) throw new InternalServerErrorException(error.message);
    return this.mapEntityToAccessModel(data);
  };

  public markAsCompleted = async (id: number, userId: number): Promise<SavingsGoalAccessModel> => {
    return this.updateStatus(id, userId, 2); // 2 = Completed
  };

  public markAsWithdrawn = async (
    id: number,
    userId: number,
    payoutAmount: number | null,
    payoutDate: Date,
    payoutAccountId: number | null,
  ): Promise<SavingsGoalAccessModel> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsGoals)
      .update({
        statusid: 5, // 5 = Withdrawn
        payoutamount: payoutAmount,
        payoutdate: payoutDate.toISOString().split('T')[0],
        payoutaccountid: payoutAccountId,
        dateupdated: new Date().toISOString(),
      })
      .eq(DatabaseColumns.EntityId, id)
      .eq(DatabaseColumns.UserId, userId)
      .select()
      .single<SavingsGoalEntity>();

    if (error) throw new InternalServerErrorException(error.message);
    return this.mapEntityToAccessModel(data);
  };

  // Plata retenida en una entidad intervenida (#316)
  public setFrozen = async (id: number, userId: number, frozenSince: string | null): Promise<SavingsGoalAccessModel> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsGoals)
      .update({ frozensince: frozenSince, dateupdated: new Date().toISOString() })
      .eq(DatabaseColumns.EntityId, id)
      .eq(DatabaseColumns.UserId, userId)
      .select()
      .single<SavingsGoalEntity>();

    if (error) throw new InternalServerErrorException(error.message);
    return this.mapEntityToAccessModel(data);
  };

  public delete = async (id: number, userId: number): Promise<void> => {
    const { error } = await this.dbContext
      .from(TableEnum.SavingsGoals)
      .delete()
      .eq(DatabaseColumns.EntityId, id)
      .eq(DatabaseColumns.UserId, userId);

    if (error) throw new InternalServerErrorException(error.message);
  };

  public getStats = async (userId: number): Promise<{
    total: number;
    active: number;
    completed: number;
    paused: number;
    cancelled: number;
  }> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsGoals)
      .select('id, statusid')
      .eq(DatabaseColumns.UserId, userId);

    if (error) throw new InternalServerErrorException(error.message);

    const total = data?.length || 0;
    const active = data?.filter((item) => item.statusid === 1).length || 0;
    const completed = data?.filter((item) => item.statusid === 2).length || 0;
    const paused = data?.filter((item) => item.statusid === 3).length || 0;
    const cancelled = data?.filter((item) => item.statusid === 4).length || 0;

    return {
      total,
      active,
      completed,
      paused,
      cancelled,
    };
  };

  private getPaidInstallmentsCount = async (goalId: number): Promise<number> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsInstallments)
      .select('id')
      .eq('savingsgoalid', goalId)
      .eq('statusid', 2);
    if (error) return 0;
    return data?.length ?? 0;
  };

  private getPaidInstallmentsCountMap = async (goalIds: number[]): Promise<Map<number, number>> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.SavingsInstallments)
      .select('savingsgoalid')
      .in('savingsgoalid', goalIds)
      .eq('statusid', 2);

    const map = new Map<number, number>();
    if (error || !data) return map;
    data.forEach(row => {
      map.set(row.savingsgoalid, (map.get(row.savingsgoalid) ?? 0) + 1);
    });
    return map;
  };

  // Mappers privados
  private mapEntityToAccessModel = (
    entity: SavingsGoalEntity,
    paidInstallmentsCount = 0,
  ): SavingsGoalAccessModel => {
    return new SavingsGoalAccessModel(
      entity.id,
      entity.userid,
      entity.currencyid,
      entity.name,
      entity.targetamount,
      entity.currentamount ?? 0,
      entity.progressiontypeid,
      entity.statusid,
      new Date(entity.startdate),
      entity.description ?? null,
      entity.numberofinstallments ?? null,
      entity.baseamount ?? null,
      entity.incrementamount ?? null,
      entity.expectedenddate ? new Date(entity.expectedenddate) : null,
      entity.completeddate ? new Date(entity.completeddate) : null,
      new Date(entity.datecreated),
      new Date(entity.dateupdated),
      entity.frequencyid ?? null,
      entity.annual_rate_percentage ?? null,
      entity.payment_period ?? null,
      entity.institutionid ?? null,
      entity.payoutdate ? new Date(entity.payoutdate) : null,
      entity.payoutamount ?? null,
      entity.planneddestination ?? null,
      paidInstallmentsCount,
      entity.payoutaccountid ?? null,
      entity.frozensince ?? null,
    );
  };

  private mapAccessRequestToEntity = (accessRequest: CreateSavingsGoalAccessRequest): SavingsGoalEntity => {
    const entity = new SavingsGoalEntity(
      accessRequest.userId,
      accessRequest.currencyId,
      accessRequest.name,
      accessRequest.targetAmount,
      accessRequest.progressionTypeId,
      1, // Default: Active
      accessRequest.startDate,
      accessRequest.description,
      0, // currentAmount = 0 al crear
      accessRequest.numberOfInstallments,
      accessRequest.baseAmount,
      accessRequest.incrementAmount,
      accessRequest.expectedEndDate,
    );
    entity.frequencyid = accessRequest.frequencyId ?? null;
    entity.annual_rate_percentage = accessRequest.annualRatePercentage ?? null;
    entity.payment_period = accessRequest.paymentPeriod ?? null;
    entity.institutionid = accessRequest.institutionId ?? null;
    entity.payoutdate = accessRequest.payoutDate ?? null;
    entity.planneddestination = accessRequest.plannedDestination ?? null;
    return entity;
  };

  private mapUpdateRequestToEntity = (accessRequest: UpdateSavingsGoalAccessRequest): SavingsGoalEntity => {
    const entity = new SavingsGoalEntity(
      accessRequest.userId,
      accessRequest.currencyId,
      accessRequest.name,
      accessRequest.targetAmount,
      accessRequest.progressionTypeId,
      accessRequest.statusId,
      accessRequest.startDate,
      accessRequest.description,
      accessRequest.currentAmount,
      accessRequest.numberOfInstallments,
      accessRequest.baseAmount,
      accessRequest.incrementAmount,
      accessRequest.expectedEndDate,
      accessRequest.completedDate,
      accessRequest.dateCreated,
      accessRequest.dateUpdated,
    );
    entity.id = accessRequest.id;
    entity.frequencyid = accessRequest.frequencyId ?? null;
    entity.annual_rate_percentage = accessRequest.annualRatePercentage ?? null;
    entity.payment_period = accessRequest.paymentPeriod ?? null;
    entity.institutionid = accessRequest.institutionId ?? null;
    entity.payoutdate = accessRequest.payoutDate ?? null;
    entity.payoutamount = accessRequest.payoutAmount ?? null;
    entity.planneddestination = accessRequest.plannedDestination ?? null;
    return entity;
  };
}