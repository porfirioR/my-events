import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { BaseAccessService } from './base-access.service';
import { DbContextService } from './db-context.service';
import { DatabaseColumns, TableEnum } from '../../../utility/enums';
import { CategoryBudgetAccessModel, CategoryBudgetUpsert, ICategoryBudgetAccessService } from '../../contract/budgets';
import { CategoryBudgetEntity } from '../entities/category-budget.entity';

// Topes mensuales por categoría de MyMoney (#309): los cargados en my-events y los traídos del export
@Injectable()
export class CategoryBudgetAccessService extends BaseAccessService implements ICategoryBudgetAccessService {
  constructor(dbContextService: DbContextService) {
    super(dbContextService);
  }

  public getAll = async (userId: number): Promise<CategoryBudgetAccessModel[]> => {
    const { data, error } = await this.dbContext
      .from(TableEnum.CategoryBudgets)
      .select(DatabaseColumns.All)
      .eq(DatabaseColumns.UserId, userId)
      .order('validfrom', { ascending: true });

    if (error) throw new InternalServerErrorException(error.message);
    return ((data as CategoryBudgetEntity[]) ?? []).map(entity => new CategoryBudgetAccessModel(
      entity.id,
      entity.userid,
      entity.categoryexternalid,
      Number(entity.source),
      entity.validfrom,
      entity.amount === null ? null : Number(entity.amount),
    ));
  };

  public deleteByCategory = async (userId: number, categoryExternalId: string): Promise<void> => {
    const { error } = await this.dbContext
      .from(TableEnum.CategoryBudgets)
      .delete()
      .eq(DatabaseColumns.UserId, userId)
      .eq('categoryexternalid', categoryExternalId);

    if (error) throw new InternalServerErrorException(error.message);
  };

  public upsert = async (userId: number, rows: CategoryBudgetUpsert[]): Promise<void> => {
    if (rows.length === 0) return;
    const now = new Date().toISOString();
    const { error } = await this.dbContext
      .from(TableEnum.CategoryBudgets)
      .upsert(
        rows.map(row => ({
          userid: userId,
          categoryexternalid: row.categoryExternalId,
          source: row.source,
          validfrom: row.validFrom,
          amount: row.amount,
          dateupdated: now,
        })),
        { onConflict: 'userid,categoryexternalid,source,validfrom' },
      );

    if (error) throw new InternalServerErrorException(error.message);
  };
}
