import { BudgetOrigin } from '../../../utility/helpers/budget.helper';
import { HealthStatus } from '../../../utility/helpers/financial-health.helper';

// Cómo está el mes respecto de lo importado de MyMoney:
// complete = mes terminado e importado hasta sus últimos días; inProgress = el mes actual;
// partial = mes terminado al que le faltan movimientos de los últimos días; empty = sin movimientos
export type BudgetMonthState = 'complete' | 'inProgress' | 'partial' | 'empty';

// Tope y consumo de una categoría en el mes (#309)
export class BudgetCategoryModel {
  constructor(
    public readonly categoryExternalId: string,
    public readonly name: string,
    public readonly isEssential: boolean,
    // Tope vigente (null = sin tope) y de dónde sale: el de my-events gana sobre el de MyMoney
    public readonly amount: number | null,
    public readonly origin: BudgetOrigin | null,
    // El de MyMoney, para mostrarlo cuando el de my-events lo reemplaza
    public readonly myMoneyAmount: number | null,
    public readonly spent: number,
    public readonly remaining: number | null,
    public readonly percentage: number | null,
    public readonly status: HealthStatus | null,
    // Promedio de los meses anteriores con datos, redondeado hacia arriba
    public readonly suggestion: number | null,
  ) {}
}

export class BudgetSummaryModel {
  constructor(
    // 'YYYY-MM'
    public readonly month: string,
    public readonly currencyId: number,
    public readonly state: BudgetMonthState,
    public readonly lastImportedDate: string | null,
    // % del mes transcurrido (100 en meses pasados, 0 en futuros): para marcar "hoy" en las barras
    public readonly monthProgress: number,
    public readonly totalBudget: number,
    public readonly budgetedSpent: number,
    public readonly unbudgetedSpent: number,
    public readonly totalSpent: number,
    // Reintegros del mes: van aparte porque no están ligados a una categoría de gasto
    public readonly refunds: number,
    public readonly overBudgetCount: number,
    public readonly status: HealthStatus | null,
    public readonly categories: BudgetCategoryModel[],
  ) {}
}
