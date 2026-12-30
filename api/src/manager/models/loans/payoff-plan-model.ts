import { DebtPayoffStrategy } from '../../../utility/helpers/debt-payoff.helper';

// Préstamo que entra en la simulación (#310)
export class PayoffPlanLoanModel {
  constructor(
    public readonly loanId: number,
    public readonly name: string,
    public readonly balance: number,
    public readonly annualRatePercentage: number,
    // Próxima cuota del cronograma
    public readonly monthlyPayment: number,
    // Último vencimiento del cronograma 'YYYY-MM'
    public readonly lastDueMonth: string,
  ) {}
}

// Préstamo que se muestra aparte: con cuotas atrasadas o sin cronograma de cuotas
export class PayoffPlanExcludedLoanModel {
  constructor(
    public readonly loanId: number,
    public readonly name: string,
    public readonly reason: 'overdue' | 'noSchedule',
    public readonly balance: number,
    public readonly overdueCount: number,
    public readonly overdueAmount: number,
  ) {}
}

export class PayoffPlanStrategyLoanModel {
  constructor(
    public readonly loanId: number,
    public readonly name: string,
    public readonly payoffMonth: string,
    public readonly interest: number,
  ) {}
}

// Cuánto se paga a cada deuda en un mes
export class PayoffPlanMonthPaymentModel {
  constructor(
    public readonly loanId: number,
    public readonly amount: number,
    public readonly paidOff: boolean,
  ) {}
}

export class PayoffPlanMonthModel {
  constructor(
    // 'YYYY-MM'
    public readonly month: string,
    public readonly total: number,
    public readonly payments: PayoffPlanMonthPaymentModel[],
  ) {}
}

export class PayoffPlanStrategyModel {
  constructor(
    public readonly strategy: DebtPayoffStrategy,
    public readonly debtFreeMonth: string | null,
    public readonly months: number,
    public readonly totalInterest: number,
    public readonly totalPaid: number,
    // Contra el cronograma actual
    public readonly interestSaved: number,
    public readonly monthsSaved: number,
    // Mes en que se cancela la primera deuda
    public readonly firstPayoffMonth: string | null,
    public readonly loans: PayoffPlanStrategyLoanModel[],
    // Mes desde el que se suma el extra 'YYYY-MM'
    public readonly extraFromMonth: string,
    // Mes a mes: cuánto va a cada deuda
    public readonly schedule: PayoffPlanMonthModel[],
  ) {}
}

export class PayoffPlanModel {
  constructor(
    public readonly currencyId: number,
    // Monedas con deudas para simular
    public readonly currencyIds: number[],
    public readonly extra: number,
    public readonly loans: PayoffPlanLoanModel[],
    public readonly excluded: PayoffPlanExcludedLoanModel[],
    // current, avalanche, snowball
    public readonly strategies: PayoffPlanStrategyModel[],
  ) {}
}
