import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { BaseAccessService } from './base-access.service';
import { DbContextService } from './db-context.service';
import { DatabaseColumns, TableEnum } from '../../../utility/enums';
import { IRecurringExpenseDecisionAccessService, RecurringExpenseDecisionAccessModel } from '../../contract/recurring-expenses';
import { RecurringExpenseDecisionEntity } from '../entities/recurring-expense-decision.entity';

// Decisiones del usuario sobre los gastos recurrentes detectados en MyMoney (#312)
@Injectable()
export class RecurringExpenseDecisionAccessService extends BaseAccessService implements IRecurringExpenseDecisionAccessService {
  constructor(dbContextService: DbContextService) {
    super(dbContextService);
  }

  public getAll = async (userId: number): Promise<RecurringExpenseDecisionAccessModel[]> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.RecurringExpenseDecisions)
      .select(DatabaseColumns.All)
      .eq(DatabaseColumns.UserId, userId);

    if (error) throw new InternalServerErrorException(error.message);
    return ((data as RecurringExpenseDecisionEntity[]) ?? []).map(entity => new RecurringExpenseDecisionAccessModel(
      entity.id,
      entity.userid,
      entity.recurringkey,
      Number(entity.status),
      entity.name,
    ));
  };

  public upsert = async (userId: number, key: string, status: number, name: string | null): Promise<void> => {
    const { error } = await this.dbContext
      .from(TableEnum.RecurringExpenseDecisions)
      .upsert(
        { userid: userId, recurringkey: key, status, name, dateupdated: new Date().toISOString() },
        { onConflict: 'userid,recurringkey' },
      );

    if (error) throw new InternalServerErrorException(error.message);
  };
}
