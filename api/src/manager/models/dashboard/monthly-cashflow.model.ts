// Ingresos, gastos y transferencias de un mes con lo importado de MyMoney (#300). Usa la misma clasificación
// que los indicadores de salud (#234), así los montos coinciden con el dashboard y el resumen por email.
export class MonthlyCashflowCategoryModel {
  constructor(
    public readonly name: string,
    public readonly amount: number,
    public readonly isEssential: boolean,
    // % del consumo bruto del mes, con un decimal
    public readonly sharePercentage: number,
  ) {}
}

export class MonthlyCashflowTotalsModel {
  constructor(
    public readonly income: number,
    public readonly extraordinaryIncome: number,
    public readonly consumption: number,
    public readonly refunds: number,
    public readonly netConsumption: number,
    public readonly essentialExpense: number,
    public readonly savingsContributions: number,
  ) {}
}

export class MonthlyCashflowModel {
  constructor(
    // 'YYYY-MM'
    public readonly month: string,
    public readonly currencyId: number,
    // false si el mes no terminó o el último import no llega a sus últimos días
    public readonly isComplete: boolean,
    // 'YYYY-MM-DD' del movimiento importado más reciente (null = nunca se importó)
    public readonly lastImportedDate: string | null,
    public readonly movementCount: number,
    public readonly totals: MonthlyCashflowTotalsModel,
    // Consumo de categorías no esenciales
    public readonly nonEssentialExpense: number,
    // Aportes que solo movieron plata que entró como transferencia (no son ahorro nuevo)
    public readonly movedSavings: number,
    // Transferencias que no son aportes a ahorros: cuotas de préstamos, pases entre cuentas…
    public readonly otherTransfersOut: number,
    public readonly topCategories: MonthlyCashflowCategoryModel[],
    public readonly previousMonth: string,
    public readonly previous: MonthlyCashflowTotalsModel | null,
    // Promedio de los meses anteriores con movimientos (hasta 6)
    public readonly averageMonths: string[],
    public readonly average: MonthlyCashflowTotalsModel | null,
  ) {}
}
