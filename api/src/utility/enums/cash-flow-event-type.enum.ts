// Movimientos que explican la proyección de lo disponible (#307)
export enum CashFlowEventType {
  LoanPayment = 1,         // cuota de un préstamo que debo (sale)
  SavingsContribution = 2, // cuota de un ahorro bloqueado: la plata deja de estar disponible (sale)
  SavingsMaturity = 3,     // vence un ahorro bloqueado (entra)
  RotatingPayout = 4,      // cobro de una rueda (entra)
  LentCollection = 5,      // cuota a cobrar de un préstamo otorgado (entra)
}
