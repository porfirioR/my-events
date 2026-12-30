import { CategoryBudgetAccessModel } from './category-budget-access.model';

export interface CategoryBudgetUpsert {
  categoryExternalId: string;
  source: number;
  validFrom: string;
  amount: number | null;
}

export interface ICategoryBudgetAccessService {
  getAll(userId: number): Promise<CategoryBudgetAccessModel[]>;
  // Crea o reemplaza la fila de (categoría, origen, mes)
  upsert(userId: number, rows: CategoryBudgetUpsert[]): Promise<void>;
}
