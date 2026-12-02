// Patrimonio de un mes, armado con los saldos que había a esa fecha (#229)
export class NetWorthHistoryPointModel {
  constructor(
    public month: string, // 'YYYY-MM'
    public total: number,
    public assets: number,
    public liabilities: number,
    public liquid: number, // liquidez inmediata, igual que el KPI "Líquido hoy"
  ) {}
}

export class NetWorthHistoryCurrencyModel {
  constructor(
    public currencyId: number,
    public points: NetWorthHistoryPointModel[],
  ) {}
}

export class NetWorthHistoryModel {
  constructor(
    // Un bloque por moneda: no se suman guaraníes con dólares
    public currencies: NetWorthHistoryCurrencyModel[],
    // Primer mes con saldos de cuentas cargados ('YYYY-MM'); antes de ese mes las cuentas no suman
    public firstBalanceMonth: string | null,
  ) {}
}
