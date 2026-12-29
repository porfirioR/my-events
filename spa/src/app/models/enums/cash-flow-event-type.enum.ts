// Movimientos que explican la proyección de lo disponible (#307)
export enum CashFlowEventType {
  LoanPayment = 1,
  SavingsContribution = 2,
  SavingsMaturity = 3,
  RotatingPayout = 4,
  LentCollection = 5,
}

export const CashFlowEventTypeLabels: Record<CashFlowEventType, string> = {
  [CashFlowEventType.LoanPayment]: 'cashFlowForecast.eventLoanPayment',
  [CashFlowEventType.SavingsContribution]: 'cashFlowForecast.eventSavingsContribution',
  [CashFlowEventType.SavingsMaturity]: 'cashFlowForecast.eventSavingsMaturity',
  [CashFlowEventType.RotatingPayout]: 'cashFlowForecast.eventRotatingPayout',
  [CashFlowEventType.LentCollection]: 'cashFlowForecast.eventLentCollection',
};

export const CashFlowEventTypeIcons: Record<CashFlowEventType, string> = {
  [CashFlowEventType.LoanPayment]: 'fa-hand-holding-dollar',
  [CashFlowEventType.SavingsContribution]: 'fa-piggy-bank',
  [CashFlowEventType.SavingsMaturity]: 'fa-unlock',
  [CashFlowEventType.RotatingPayout]: 'fa-arrows-rotate',
  [CashFlowEventType.LentCollection]: 'fa-hand-holding-hand',
};

// Lo que sale del disponible (el resto entra)
export const CASH_FLOW_OUTFLOW_TYPES: CashFlowEventType[] = [CashFlowEventType.LoanPayment, CashFlowEventType.SavingsContribution];
