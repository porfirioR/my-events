import { CashFlowEventType } from '../../../utility/enums';
import { HealthStatus } from '../../../utility/helpers/financial-health.helper';

export class CashFlowEventModel {
  constructor(
    public readonly date: string,
    public readonly type: CashFlowEventType,
    public readonly name: string,
    public readonly amount: number,
  ) {}
}

export class CashFlowMonthModel {
  constructor(
    public readonly month: string,
    public readonly opening: number,
    public readonly income: number,
    public readonly spending: number,
    public readonly debtPayments: number,
    public readonly savingsContributions: number,
    public readonly inflows: number,
    public readonly closing: number,
    public readonly cushionMonths: number | null,
    public readonly status: HealthStatus,
    public readonly events: CashFlowEventModel[],
  ) {}
}

// De dónde salen ingreso y gasto: 'imported' = promedio de MyMoney; 'manual' = parámetros del perfil;
// 'none' = no hay datos (se proyectan solo cuotas y vencimientos)
export type CashFlowDataSource = 'imported' | 'manual' | 'none';

// Proyección de lo disponible (#307), en guaraníes
export class CashFlowForecastModel {
  constructor(
    public readonly currencyId: number,
    public readonly source: CashFlowDataSource,
    // Fecha desde la que se proyecta y fecha del último saldo de cuentas cargado (null si nunca se cargó)
    public readonly startDate: string,
    public readonly balanceDate: string | null,
    // El último saldo es de un mes anterior: la proyección parte de un saldo viejo
    public readonly staleBalances: boolean,
    public readonly openingBalance: number,
    public readonly monthlyIncome: number | null,
    public readonly monthlySpending: number | null,
    public readonly monthlyEssentialExpense: number | null,
    public readonly cushionGreenMonths: number,
    public readonly cushionYellowMonths: number,
    public readonly months: CashFlowMonthModel[],
    public readonly lowestMonth: string | null,
    public readonly lowestBalance: number | null,
    public readonly firstNegativeMonth: string | null,
    // Cuotas de préstamos ya vencidas y sin pagar: no se proyectan, se avisan
    public readonly overdueDebtCount: number,
    public readonly overdueDebtAmount: number,
  ) {}
}
