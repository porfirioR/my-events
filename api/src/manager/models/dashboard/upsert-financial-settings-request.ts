export class UpsertFinancialSettingsRequest {
  constructor(
    public readonly userId: number,
    public readonly monthlyNetIncome: number | null,
    public readonly monthlyEssentialExpense: number | null,
    public readonly cushionGreenMonths: number,
    public readonly cushionYellowMonths: number,
    public readonly savingsGreenPercentage: number,
    public readonly savingsYellowPercentage: number,
    public readonly debtGreenPercentage: number,
    public readonly debtYellowPercentage: number,
    public readonly monthlySummaryEmail: boolean,
    public readonly language: string,
    // Avisos semanales por email (#311)
    public readonly weeklyRemindersEmail: boolean = true,
  ) {}
}
