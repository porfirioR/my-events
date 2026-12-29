export class AccountApiModel {
  constructor(
    public id: number,
    public userId: number,
    public institutionId: number,
    public currencyId: number,
    public name: string,
    public type: number,
    public isActive: boolean,
    public notes: string | null,
    // Saldo actual = último snapshot; null si todavía no se cargó ningún mes
    public currentBalance: number | null,
    public lastSnapshotDate: string | null,
    // Retenida en un banco o cooperativa intervenida desde esa fecha (#316); null = no retenida
    public frozenSince: string | null = null,
  ) {}
}
