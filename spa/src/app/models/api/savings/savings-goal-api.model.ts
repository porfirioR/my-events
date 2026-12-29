export interface SavingsGoalApiModel {
  id: number;
  userId: number;
  currencyId: number;
  name: string;
  targetAmount: number;
  currentAmount: number;
  progressionTypeId: number;
  statusId: number;
  startDate: Date;
  description: string | null;
  numberOfInstallments: number | null;
  baseAmount: number | null;
  incrementAmount: number | null;
  expectedEndDate: Date | null;
  completedDate: Date | null;
  dateCreated: Date;
  dateUpdated: Date;
  frequencyId: number | null;
  annualRatePercentage: number | null;
  paymentPeriod: number | null;
  institutionId: number | null;
  payoutDate: Date | null;
  payoutAmount: number | null;
  plannedDestination: string | null;
  paidInstallmentsCount: number;
  // Cuenta donde se acreditó el cobro (null si no se eligió)
  payoutAccountId: number | null;
  // Retenido en un banco o cooperativa intervenida desde esa fecha (#316); null = no retenido
  frozenSince: string | null;
}
