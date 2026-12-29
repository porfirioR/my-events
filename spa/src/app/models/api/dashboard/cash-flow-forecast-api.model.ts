import { HealthStatus } from './financial-health-api.model';

export interface CashFlowEventApiModel {
  date: string;
  type: number;
  name: string;
  amount: number;
}

export interface CashFlowMonthApiModel {
  month: string; // 'YYYY-MM'
  opening: number;
  income: number;
  spending: number;
  debtPayments: number;
  savingsContributions: number;
  inflows: number;
  closing: number;
  cushionMonths: number | null;
  status: HealthStatus;
  events: CashFlowEventApiModel[];
}

// 'imported' = promedios de MyMoney; 'manual' = parámetros del perfil; 'none' = sin datos de ingreso/gasto
export type CashFlowDataSource = 'imported' | 'manual' | 'none';

// Proyección de lo disponible (#307), en guaraníes
export interface CashFlowForecastApiModel {
  currencyId: number;
  source: CashFlowDataSource;
  startDate: string;
  balanceDate: string | null;
  staleBalances: boolean;
  openingBalance: number;
  monthlyIncome: number | null;
  monthlySpending: number | null;
  monthlyEssentialExpense: number | null;
  cushionGreenMonths: number;
  cushionYellowMonths: number;
  months: CashFlowMonthApiModel[];
  lowestMonth: string | null;
  lowestBalance: number | null;
  firstNegativeMonth: string | null;
  overdueDebtCount: number;
  overdueDebtAmount: number;
}
