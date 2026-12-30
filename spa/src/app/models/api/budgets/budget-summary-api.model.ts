import { HealthStatus } from '../dashboard/financial-health-api.model';

// De dónde sale el tope: el cargado en my-events gana sobre el de MyMoney (#309)
export type BudgetOrigin = 'myEvents' | 'myMoney';

// complete = mes terminado e importado; inProgress = el mes actual; partial = terminado pero le
// faltan movimientos de los últimos días; empty = sin movimientos importados
export type BudgetMonthState = 'complete' | 'inProgress' | 'partial' | 'empty';

export interface BudgetCategoryApiModel {
  categoryExternalId: string;
  name: string;
  isEssential: boolean;
  // null = sin tope
  amount: number | null;
  origin: BudgetOrigin | null;
  myMoneyAmount: number | null;
  spent: number;
  remaining: number | null;
  percentage: number | null;
  status: HealthStatus | null;
  suggestion: number | null;
}

export interface BudgetSummaryApiModel {
  month: string;
  currencyId: number;
  state: BudgetMonthState;
  lastImportedDate: string | null;
  // % del mes transcurrido: 100 en meses pasados
  monthProgress: number;
  totalBudget: number;
  budgetedSpent: number;
  unbudgetedSpent: number;
  totalSpent: number;
  refunds: number;
  overBudgetCount: number;
  status: HealthStatus | null;
  categories: BudgetCategoryApiModel[];
}
