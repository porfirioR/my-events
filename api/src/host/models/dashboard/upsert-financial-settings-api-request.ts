// Sin ValidationPipe global: los valores pueden llegar como string; el manager los valida
export class UpsertFinancialSettingsApiRequest {
  monthlyNetIncome?: number | string | null;
  monthlyEssentialExpense?: number | string | null;
  cushionGreenMonths: number | string;
  cushionYellowMonths: number | string;
  savingsGreenPercentage: number | string;
  savingsYellowPercentage: number | string;
  debtGreenPercentage: number | string;
  debtYellowPercentage: number | string;
  // Resumen mensual por email (#263); si no viene, queda activado y en español
  monthlySummaryEmail?: boolean | string;
  language?: string;
  // Avisos semanales por email (#311); si no viene, quedan activados
  weeklyRemindersEmail?: boolean | string;
}
