// Gastos recurrentes detectados en MyMoney (#312)
export type RecurringExpenseStatus = 'pending' | 'confirmed' | 'ignored';

export interface RecurringExpenseApiModel {
  key: string;
  categoryExternalId: string;
  categoryName: string;
  // Nombre sugerido a partir de la descripción ('' = usar la categoría)
  note: string;
  // Nombre elegido por el usuario
  name: string | null;
  status: RecurringExpenseStatus;
  averageAmount: number;
  lastAmount: number;
  // 'YYYY-MM-DD'
  lastDate: string;
  usualDay: number;
  // 'YYYY-MM'
  monthsSeen: string[];
  increase: { percentage: number; previousAmount: number; previousMonth: string } | null;
}

export interface RecurringExpensesSummaryApiModel {
  currencyId: number;
  lastImportedDate: string | null;
  // Últimos 6 meses 'YYYY-MM'
  months: string[];
  monthlyTotal: number;
  confirmedTotal: number;
  pendingCount: number;
  monthlyIncome: number | null;
  incomePercentage: number | null;
  items: RecurringExpenseApiModel[];
  ignored: RecurringExpenseApiModel[];
}

export interface SaveRecurringExpenseApiRequest {
  key: string;
  status: RecurringExpenseStatus;
  // null = el nombre sugerido
  name: string | null;
}
