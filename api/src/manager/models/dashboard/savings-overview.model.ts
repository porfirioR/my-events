// Metas de ahorro para el conector de Claude (#300): avance, cuotas, vencimiento y rendimiento de cada una
export class SavingsOverviewInstallmentModel {
  constructor(
    // 'YYYY-MM-DD'
    public readonly dueDate: string | null,
    public readonly amount: number,
  ) {}
}

export class SavingsOverviewGoalModel {
  constructor(
    public readonly name: string,
    public readonly progressionTypeId: number,
    public readonly statusId: number,
    public readonly institutionName: string | null,
    public readonly currencyId: number,
    public readonly currentAmount: number,
    public readonly targetAmount: number,
    // 0 a 100, con un decimal
    public readonly progressPercentage: number,
    public readonly startDate: string | null,
    public readonly expectedEndDate: string | null,
    public readonly paidInstallments: number,
    public readonly totalInstallments: number,
    public readonly nextInstallment: SavingsOverviewInstallmentModel | null,
    // Cuotas pendientes con vencimiento anterior a hoy
    public readonly overdueCount: number,
    public readonly overdueAmount: number,
    public readonly annualRatePercentage: number | null,
    // Intereses esperados al vencimiento (programado, plazo fijo, CDA), como los muestra el detalle del ahorro
    public readonly estimatedYield: number | null,
    public readonly payoutDate: string | null,
    public readonly payoutAmount: number | null,
    // Cobrado menos lo aportado, solo si ya se cobró y hay rendimiento estimado con qué comparar
    public readonly actualYield: number | null,
    public readonly payoutAccountName: string | null,
    public readonly plannedDestination: string | null,
  ) {}
}

export class SavingsOverviewTotalModel {
  constructor(
    public readonly currencyId: number,
    // Ahorrado en las metas que todavía tienen plata (activas, completadas o pausadas)
    public readonly saved: number,
    public readonly target: number,
  ) {}
}

export class SavingsOverviewModel {
  constructor(
    public readonly goals: SavingsOverviewGoalModel[],
    public readonly totals: SavingsOverviewTotalModel[],
  ) {}
}
