import { HealthStatus } from './financial-health-api.model';

// Resumen del año (#313). Todo en guaraníes, como los indicadores.
export interface YearMonthChangeApiModel {
  month: string;
  change: number;
}

export interface YearNetWorthApiModel {
  startMonth: string;
  start: number;
  endMonth: string;
  end: number;
  change: number;
  changePercentage: number | null;
  bestMonth: YearMonthChangeApiModel | null;
  worstMonth: YearMonthChangeApiModel | null;
  // Empezó a cargar saldos durante el año: el cambio es desde startMonth
  partial: boolean;
}

export interface YearPayoutApiModel {
  name: string;
  date: string;
  amount: number;
  gain: number | null;
}

export interface YearSavingsApiModel {
  contributed: number;
  withdrawn: number;
  payouts: YearPayoutApiModel[];
  payoutTotal: number;
  gain: number;
}

export interface YearDebtsApiModel {
  paid: number;
  paymentCount: number;
  start: number;
  end: number;
  // Positivo = la deuda bajó
  reduction: number;
  finishedLoans: { name: string; date: string }[];
}

export interface YearSpendingApiModel {
  total: number;
  monthsWithData: string[];
  missingMonths: string[];
  topCategories: { name: string; amount: number; percentage: number }[];
  topMonth: { month: string; amount: number } | null;
  previousYear: { total: number; change: number; changePercentage: number | null; months: number } | null;
}

export interface YearIndicatorApiModel {
  value: number | null;
  status: HealthStatus | null;
}

export interface YearHealthApiModel {
  cushionMonths: YearIndicatorApiModel;
  savingsRate: YearIndicatorApiModel;
  debtRate: YearIndicatorApiModel;
  source: 'imported' | 'manual';
}

export interface YearInReviewApiModel {
  year: number;
  inProgress: boolean;
  lastMonth: string;
  netWorth: YearNetWorthApiModel | null;
  savings: YearSavingsApiModel | null;
  debts: YearDebtsApiModel | null;
  spending: YearSpendingApiModel | null;
  health: YearHealthApiModel | null;
}
