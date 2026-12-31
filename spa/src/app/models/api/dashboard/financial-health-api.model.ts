// Indicadores de salud financiera (#228). Por ahora solo en guaraníes.

export type HealthStatus = 'good' | 'warning' | 'bad';

export interface HealthThresholdsApiModel {
  cushionGreenMonths: number;
  cushionYellowMonths: number;
  savingsGreenPercentage: number;
  savingsYellowPercentage: number;
  // En cuotas, más bajo es mejor
  debtGreenPercentage: number;
  debtYellowPercentage: number;
}

export interface FinancialSettingsApiModel {
  currencyId: number;
  monthlyNetIncome: number | null;
  monthlyEssentialExpense: number | null;
  thresholds: HealthThresholdsApiModel;
  // Resumen mensual por email (#263) y su idioma
  monthlySummaryEmail: boolean;
  language: string;
  // Avisos semanales por email (#311)
  weeklyRemindersEmail: boolean;
}

export interface HealthIndicatorApiModel {
  // null si falta el parámetro para calcularlo
  value: number | null;
  status: HealthStatus | null;
}

// 'imported' = promedio de los movimientos de My Money (#234); 'manual' = parámetros del perfil y cuotas del mes
export type HealthDataSource = 'imported' | 'manual';

export interface FinancialHealthApiModel {
  currencyId: number;
  liquidImmediate: number;
  monthlySavingsContributions: number;
  monthlyLoanInstallments: number;
  monthlyNetIncome: number | null;
  monthlyEssentialExpense: number | null;
  cushionMonths: HealthIndicatorApiModel;
  savingsRate: HealthIndicatorApiModel;
  debtRate: HealthIndicatorApiModel;
  thresholds: HealthThresholdsApiModel;
  source: HealthDataSource;
  // Meses promediados ('YYYY-MM') y los que no tienen datos importados
  importedMonths: string[];
  missingImportedMonths: string[];
  monthlyNetConsumption: number | null;
}

export class UpsertFinancialSettingsApiRequest {
  constructor(
    public monthlyNetIncome: number | null,
    public monthlyEssentialExpense: number | null,
    public cushionGreenMonths: number,
    public cushionYellowMonths: number,
    public savingsGreenPercentage: number,
    public savingsYellowPercentage: number,
    public debtGreenPercentage: number,
    public debtYellowPercentage: number,
    public monthlySummaryEmail: boolean,
    // El del resumen por email: se guarda el idioma actual de la app
    public language: string,
    public weeklyRemindersEmail: boolean,
  ) {}
}
