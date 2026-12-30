import { RecurringIncrease } from '../../../utility/helpers/recurring-expense.helper';

export type RecurringExpenseStatus = 'pending' | 'confirmed' | 'ignored';

// Un gasto recurrente detectado en MyMoney con lo que decidió el usuario (#312)
export class RecurringExpenseModel {
  constructor(
    public readonly key: string,
    public readonly categoryExternalId: string,
    public readonly categoryName: string,
    // Nombre sugerido a partir de la descripción del último pago ('' si no tiene: se usa la categoría)
    public readonly note: string,
    // Nombre elegido por el usuario (null = el sugerido)
    public readonly name: string | null,
    public readonly status: RecurringExpenseStatus,
    public readonly averageAmount: number,
    public readonly lastAmount: number,
    // 'YYYY-MM-DD'
    public readonly lastDate: string,
    public readonly usualDay: number,
    // Meses 'YYYY-MM' en que se pagó (de months)
    public readonly monthsSeen: string[],
    public readonly increase: RecurringIncrease | null,
  ) {}
}

export class RecurringExpensesSummaryModel {
  constructor(
    public readonly currencyId: number,
    // Último movimiento importado: la detección mira los meses hasta ese
    public readonly lastImportedDate: string | null,
    // Últimos 6 meses 'YYYY-MM' que se miran
    public readonly months: string[],
    // Suma por mes de los recurrentes no ignorados (monto promedio de cada uno)
    public readonly monthlyTotal: number,
    public readonly confirmedTotal: number,
    public readonly pendingCount: number,
    // Ingreso habitual promedio de los 3 meses anteriores; null sin datos
    public readonly monthlyIncome: number | null,
    // monthlyTotal sobre monthlyIncome, en %
    public readonly incomePercentage: number | null,
    public readonly items: RecurringExpenseModel[],
    // Ignorados que se siguen detectando: se pueden volver a mostrar
    public readonly ignored: RecurringExpenseModel[],
  ) {}
}
