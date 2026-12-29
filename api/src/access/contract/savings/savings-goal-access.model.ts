export class SavingsGoalAccessModel {
  constructor(
    public readonly id: number,
    public readonly userId: number,
    public readonly currencyId: number,
    public readonly name: string,
    public readonly targetAmount: number,
    public readonly currentAmount: number,
    public readonly progressionTypeId: number,
    public readonly statusId: number,
    public readonly startDate: Date,
    public readonly description: string | null,
    public readonly numberOfInstallments: number | null,
    public readonly baseAmount: number | null,
    public readonly incrementAmount: number | null,
    public readonly expectedEndDate: Date | null,
    public readonly completedDate: Date | null,
    public readonly dateCreated: Date,
    public readonly dateUpdated: Date,
    public readonly frequencyId: number | null,
    public readonly annualRatePercentage: number | null,
    public readonly paymentPeriod: number | null,
    public readonly institutionId: number | null,
    public readonly payoutDate: Date | null,
    public readonly payoutAmount: number | null,
    public readonly plannedDestination: string | null,
    public readonly paidInstallmentsCount: number = 0,
    // Cuenta donde se acreditó el cobro (null si no se eligió)
    public readonly payoutAccountId: number | null = null,
    // Desde cuándo está retenido en una entidad intervenida (#316, 'YYYY-MM-DD'); null = no retenido.
    // Lo retenido no suma al patrimonio ni cuenta como disponible
    public readonly frozenSince: string | null = null,
  ) {}
}