import { HealthStatus } from './financial-health.helper';

// Presupuesto mensual por categoría de consumo de MyMoney (#309).
// El tope puede venir de MyMoney (export) o cargarse en my-events; el de my-events gana.

// Desde este % del tope la categoría queda "cerca del tope"; arriba de 100 %, excedida
export const BUDGET_WARNING_PERCENTAGE = 80;
// La sugerencia se redondea hacia arriba a este múltiplo (un tope "redondo" es más fácil de recordar)
const SUGGESTION_ROUNDING = 10_000;

export enum BudgetSource {
  MyEvents = 1,
  MyMoney = 2,
}

export type BudgetOrigin = 'myEvents' | 'myMoney';

export interface BudgetRow {
  categoryExternalId: string;
  source: BudgetSource;
  validFrom: string; // 'YYYY-MM-01'
  // my-events: null = volver a usar el de MyMoney; 0 = sin tope. MyMoney: 0 = sin tope
  amount: number | null;
}

export interface EffectiveBudget {
  // null = sin tope
  amount: number | null;
  origin: BudgetOrigin | null;
  // Lo que dice MyMoney para el mes (para mostrarlo cuando my-events lo reemplaza)
  myMoneyAmount: number | null;
}

export interface BudgetCategoryInput {
  categoryExternalId: string;
  name: string;
  isEssential: boolean;
}

export interface BudgetInput {
  month: string; // 'YYYY-MM'
  categories: BudgetCategoryInput[];
  // Consumo bruto del mes por categoría (la misma cifra que el resumen mensual)
  spentByCategory: Map<string, number>;
  rows: BudgetRow[];
  // Consumo de cada categoría en los meses anteriores con datos importados (para la sugerencia)
  historyByCategory: Map<string, number[]>;
}

export interface BudgetCategoryResult extends EffectiveBudget {
  categoryExternalId: string;
  name: string;
  isEssential: boolean;
  spent: number;
  // amount − spent (negativo = excedido); null sin tope
  remaining: number | null;
  // spent / amount × 100, un decimal; null sin tope
  percentage: number | null;
  status: HealthStatus | null;
  // Promedio de los meses anteriores con datos, redondeado hacia arriba; null si nunca se gastó
  suggestion: number | null;
}

export interface BudgetResult {
  categories: BudgetCategoryResult[];
  totalBudget: number;
  // Gastado en las categorías con tope
  budgetedSpent: number;
  // Gastado en categorías sin tope
  unbudgetedSpent: number;
  totalSpent: number;
  overBudgetCount: number;
  status: HealthStatus | null;
}

// Tope de una categoría de gasto en el export de MyMoney: undefined = el export no lo trae (no se toca nada)
export interface MyMoneyBudgetInput {
  categoryExternalId: string;
  budget: number | null | undefined;
}

export interface BudgetUpsert {
  categoryExternalId: string;
  validFrom: string;
  amount: number;
}

export class BudgetHelper {
  // Tope vigente en el mes: el de my-events si hay uno vigente (y no es "usar el de MyMoney"), si no el de MyMoney
  static effective(rows: BudgetRow[], categoryExternalId: string, month: string): EffectiveBudget {
    const own = BudgetHelper.latest(rows, categoryExternalId, BudgetSource.MyEvents, month);
    const fromMyMoney = BudgetHelper.latest(rows, categoryExternalId, BudgetSource.MyMoney, month);
    const myMoneyAmount = BudgetHelper.positive(fromMyMoney?.amount);
    if (own && own.amount !== null) {
      return { amount: BudgetHelper.positive(own.amount), origin: 'myEvents', myMoneyAmount };
    }
    return { amount: myMoneyAmount, origin: myMoneyAmount === null ? null : 'myMoney', myMoneyAmount };
  }

  static status(spent: number, budget: number | null): HealthStatus | null {
    if (budget === null) return null;
    const percentage = (spent / budget) * 100;
    if (percentage > 100) return 'bad';
    return percentage >= BUDGET_WARNING_PERCENTAGE ? 'warning' : 'good';
  }

  static suggestion(history: number[]): number | null {
    if (history.length === 0) return null;
    const average = history.reduce((sum, amount) => sum + amount, 0) / history.length;
    return average > 0 ? Math.ceil(average / SUGGESTION_ROUNDING) * SUGGESTION_ROUNDING : null;
  }

  // Topes de MyMoney que cambiaron respecto de lo guardado: una fila nueva desde el mes del export.
  // Una categoría sin tope que nunca tuvo uno no genera fila
  static planMyMoneySync(rows: BudgetRow[], incoming: MyMoneyBudgetInput[], month: string): BudgetUpsert[] {
    return incoming
      .filter(item => item.budget !== undefined)
      .flatMap(item => {
        const amount = BudgetHelper.positive(item.budget) ?? 0;
        const current = BudgetHelper.latest(rows, item.categoryExternalId, BudgetSource.MyMoney, month);
        const currentAmount = current ? Number(current.amount ?? 0) : null;
        if (currentAmount === amount || (currentAmount === null && amount === 0)) return [];
        return [{ categoryExternalId: item.categoryExternalId, validFrom: `${month}-01`, amount }];
      });
  }

  // Primero las que tienen tope (las más pasadas arriba), después las demás por lo gastado.
  // Una categoría que ya no existe en el mapeo pero tiene gasto en el mes también aparece
  static build(input: BudgetInput): BudgetResult {
    const known = new Map(input.categories.map(c => [c.categoryExternalId, c]));
    const ids = [...new Set([...input.categories.map(c => c.categoryExternalId), ...input.spentByCategory.keys()])];

    const categories = ids.map(id => {
      const category = known.get(id);
      const spent = input.spentByCategory.get(id) ?? 0;
      const budget = BudgetHelper.effective(input.rows, id, input.month);
      return {
        categoryExternalId: id,
        name: category?.name ?? id,
        isEssential: category?.isEssential ?? false,
        ...budget,
        spent,
        remaining: budget.amount === null ? null : budget.amount - spent,
        percentage: budget.amount === null ? null : Math.round((spent / budget.amount) * 1000) / 10,
        status: BudgetHelper.status(spent, budget.amount),
        suggestion: BudgetHelper.suggestion(input.historyByCategory.get(id) ?? []),
      };
    }).sort((a, b) =>
      Number(a.amount === null) - Number(b.amount === null)
      || (b.percentage ?? 0) - (a.percentage ?? 0)
      || b.spent - a.spent
      || a.name.localeCompare(b.name));

    const budgeted = categories.filter(c => c.amount !== null);
    const totalBudget = budgeted.reduce((sum, c) => sum + c.amount!, 0);
    const budgetedSpent = budgeted.reduce((sum, c) => sum + c.spent, 0);
    const totalSpent = categories.reduce((sum, c) => sum + c.spent, 0);
    return {
      categories,
      totalBudget,
      budgetedSpent,
      unbudgetedSpent: totalSpent - budgetedSpent,
      totalSpent,
      overBudgetCount: budgeted.filter(c => c.status === 'bad').length,
      status: totalBudget > 0 ? BudgetHelper.status(budgetedSpent, totalBudget) : null,
    };
  }

  private static latest(rows: BudgetRow[], categoryExternalId: string, source: BudgetSource, month: string): BudgetRow | undefined {
    const monthStart = `${month}-01`;
    return rows
      .filter(r => r.categoryExternalId === categoryExternalId && r.source === source && r.validFrom <= monthStart)
      .sort((a, b) => a.validFrom.localeCompare(b.validFrom))
      .at(-1);
  }

  private static positive(amount: number | null | undefined): number | null {
    const value = Number(amount ?? 0);
    return Number.isFinite(value) && value > 0 ? value : null;
  }
}
