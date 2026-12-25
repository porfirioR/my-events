// Cuentas activas con su último saldo para el conector de Claude (#300)
export class AccountOverviewModel {
  constructor(
    public readonly name: string,
    public readonly type: number,
    public readonly institutionName: string | null,
    public readonly currencyId: number,
    // null = nunca se cargó un saldo
    public readonly balance: number | null,
    // 'YYYY-MM' del último saldo cargado
    public readonly balanceMonth: string | null,
    // Meses entre el último saldo y el mes actual (0 = está al día)
    public readonly monthsSinceUpdate: number | null,
  ) {}
}

export class AccountsOverviewTotalModel {
  constructor(
    public readonly currencyId: number,
    public readonly balance: number,
  ) {}
}

export class AccountsOverviewModel {
  constructor(
    // 'YYYY-MM'
    public readonly currentMonth: string,
    public readonly accounts: AccountOverviewModel[],
    public readonly totals: AccountsOverviewTotalModel[],
  ) {}
}
