// Patrimonio de un mes, armado con los saldos que había a esa fecha (#229)
export interface NetWorthHistoryPointApiModel {
  month: string; // 'YYYY-MM'
  total: number;
  assets: number;
  liabilities: number;
  liquid: number; // liquidez inmediata, igual que el KPI "Líquido hoy"
}

export interface NetWorthHistoryCurrencyApiModel {
  currencyId: number;
  points: NetWorthHistoryPointApiModel[];
}

export interface NetWorthHistoryApiModel {
  // Un bloque por moneda: no se suman guaraníes con dólares
  currencies: NetWorthHistoryCurrencyApiModel[];
  // Primer mes con saldos de cuentas cargados ('YYYY-MM'); antes de ese mes las cuentas no suman
  firstBalanceMonth: string | null;
}
