// Plan para salir de deudas (#310): es una simulación, no cambia préstamos ni cuotas
export type DebtPayoffStrategy = 'current' | 'avalanche' | 'snowball';

export interface PayoffPlanLoanApiModel {
  loanId: number;
  name: string;
  balance: number;
  annualRatePercentage: number;
  monthlyPayment: number;
  // 'YYYY-MM'
  lastDueMonth: string;
}

export interface PayoffPlanExcludedLoanApiModel {
  loanId: number;
  name: string;
  reason: 'overdue' | 'noSchedule';
  balance: number;
  overdueCount: number;
  overdueAmount: number;
}

// Cuánto se paga a cada deuda en un mes (cuota + extra)
export interface PayoffPlanMonthApiModel {
  // 'YYYY-MM'
  month: string;
  total: number;
  payments: { loanId: number; amount: number; paidOff: boolean }[];
}

export interface PayoffPlanStrategyApiModel {
  strategy: DebtPayoffStrategy;
  debtFreeMonth: string | null;
  months: number;
  totalInterest: number;
  totalPaid: number;
  interestSaved: number;
  monthsSaved: number;
  firstPayoffMonth: string | null;
  loans: { loanId: number; name: string; payoffMonth: string; interest: number }[];
  // Mes desde el que se suma el extra 'YYYY-MM'
  extraFromMonth: string;
  schedule: PayoffPlanMonthApiModel[];
}

export interface PayoffPlanApiModel {
  currencyId: number;
  currencyIds: number[];
  extra: number;
  loans: PayoffPlanLoanApiModel[];
  excluded: PayoffPlanExcludedLoanApiModel[];
  strategies: PayoffPlanStrategyApiModel[];
}
