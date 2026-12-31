// Vínculo entre un movimiento importado de MyMoney y lo que concilia: una cuota que paga (#233) o el
// cobro de un ahorro (#286). Exactamente uno de los tres, salvo ignored: la transferencia "No corresponde"
// a ninguna cuota y el vínculo no apunta a nada.
export class ImportedMovementLinkAccessModel {
  constructor(
    public readonly id: number,
    public readonly importedMovementId: number,
    public readonly savingsInstallmentId: number | null,
    public readonly loanInstallmentId: number | null,
    public readonly savingsGoalId: number | null = null,
    public readonly ignored: boolean = false,
  ) {}
}
