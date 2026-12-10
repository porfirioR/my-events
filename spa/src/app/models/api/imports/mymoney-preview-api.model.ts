// Respuesta de POST imports/mymoney/preview (#230): lectura del export de MyMoney sin guardar nada

import { MyMoneyImportPlanApiModel } from './mymoney-import-api.model';

export type MyMoneyMovementType = 'income' | 'expense' | 'saving';

// code se traduce con myMoneyImport.issues.<code>; path dice dónde está el problema en el archivo
export interface MyMoneyIssueApiModel {
  code: string;
  path: string;
  params?: Record<string, string | number>;
}

export interface MyMoneyTotalsApiModel {
  movementCount: number;
  incomeCount: number;
  expenseCount: number;
  income: number;
  expense: number;
  // Ahorros (export v2, #286) por dirección
  savingCount: number;
  savingDeposit: number;
  savingWithdrawal: number;
  savingYield: number;
  // income - expense - aportes + retiros
  net: number;
}

export interface MyMoneyMonthSummaryApiModel extends MyMoneyTotalsApiModel {
  // 'YYYY-MM'
  month: string;
}

export interface MyMoneyCategorySummaryApiModel {
  id: string;
  name: string;
  type: MyMoneyMovementType;
  active: boolean;
  movementCount: number;
  // Ahorros: aportes - retiros
  total: number;
  deposited: number;
  withdrawn: number;
  yielded: number;
}

export interface MyMoneySummaryApiModel {
  exportedAt: string;
  timezone: string;
  currency: string;
  from: string;
  to: string;
  totals: MyMoneyTotalsApiModel;
  months: MyMoneyMonthSummaryApiModel[];
  categories: MyMoneyCategorySummaryApiModel[];
  relatedGroupCount: number;
}

export interface MyMoneyPreviewApiModel {
  fileName: string;
  valid: boolean;
  errors: MyMoneyIssueApiModel[];
  warnings: MyMoneyIssueApiModel[];
  summary: MyMoneySummaryApiModel | null;
  // Qué haría importarlo contra lo ya importado (#286)
  importPlan: MyMoneyImportPlanApiModel | null;
  version: number | null;
}
