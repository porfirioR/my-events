// Plan para salir de deudas (#310): avalancha (primero la tasa más alta) vs bola de nieve (primero el
// saldo más chico) con un monto extra por mes, contra el cronograma actual como referencia.
//
// Modelo: cada mes se paga la cuota del cronograma de cada préstamo (capital del cronograma + interés).
// El presupuesto del mes es la suma de las cuotas del cronograma más el extra; lo que sobra después de
// las cuotas va al capital del préstamo prioritario. Cuando un préstamo se cancela antes, su cuota sigue
// en el presupuesto y pasa al siguiente. El interés es el del cronograma, proporcional al saldo que
// queda: con extra 0 el resultado es exactamente el cronograma. Solo es una simulación.
// El extra empieza el mes que viene: el mes actual ya está en curso (o por terminar).

export type DebtPayoffStrategy = 'current' | 'avalanche' | 'snowball';

// Más allá de esto no se simula (50 años)
const MAX_MONTHS = 600;
// El extra se suma desde el mes que viene (índice 0 = mes actual)
const EXTRA_FROM_INDEX = 1;

export interface DebtPayoffInstallment {
  // 'YYYY-MM-DD'
  dueDate: string;
  principal: number;
  interest: number;
  // Saldo de capital después de la cuota
  remainingBalance: number;
}

export interface DebtPayoffLoan {
  loanId: number;
  name: string;
  annualRatePercentage: number;
  // Cuotas pendientes, todas desde el mes actual en adelante (los atrasados se excluyen antes)
  installments: DebtPayoffInstallment[];
}

export interface DebtPayoffLoanResult {
  loanId: number;
  name: string;
  // Mes 'YYYY-MM' en que se termina de pagar
  payoffMonth: string;
  interest: number;
}

// Cuánto se paga a cada deuda en un mes (cuota + extra, con interés)
export interface DebtPayoffMonthPayment {
  loanId: number;
  amount: number;
  // Con este pago la deuda queda cancelada
  paidOff: boolean;
}

export interface DebtPayoffMonth {
  // 'YYYY-MM'
  month: string;
  total: number;
  payments: DebtPayoffMonthPayment[];
}

export interface DebtPayoffResult {
  strategy: DebtPayoffStrategy;
  // Mes desde el que se suma el extra
  extraFromMonth: string;
  // Mes a mes, solo los meses con pagos
  schedule: DebtPayoffMonth[];
  // Mes en que se termina de pagar todo; null si no hay deudas
  debtFreeMonth: string | null;
  months: number;
  totalInterest: number;
  totalPaid: number;
  // En el orden en que se cancelan
  loans: DebtPayoffLoanResult[];
}

interface LoanState {
  loan: DebtPayoffLoan;
  // Cronograma por mes (índice desde el mes actual): capital, interés y saldo de capital antes de la cuota
  schedule: { principal: number; interest: number; balanceBefore: number }[];
  balance: number;
  // Tasa efectiva para ordenar la avalancha (interés del cronograma / saldo)
  effectiveRate: number;
  interest: number;
  payoffIndex: number | null;
}

export class DebtPayoffHelper {
  static simulate(loans: DebtPayoffLoan[], extra: number, strategy: DebtPayoffStrategy, currentMonth: string): DebtPayoffResult {
    const states = loans
      .filter(l => l.installments.length > 0)
      .map(l => DebtPayoffHelper.toState(l, currentMonth))
      .filter(s => s.balance > 0);
    const extraPerMonth = strategy === 'current' ? 0 : Math.max(0, extra);
    const horizon = Math.max(0, ...states.map(s => s.schedule.length));
    let totalPaid = 0;
    const schedule: DebtPayoffMonth[] = [];

    for (let month = 0; month < MAX_MONTHS && states.some(s => s.payoffIndex === null); month++) {
      const paid = new Map<number, number>();
      const pay = (s: LoanState, amount: number) => paid.set(s.loan.loanId, (paid.get(s.loan.loanId) ?? 0) + amount);
      // Lo que se iba a pagar este mes según el cronograma, más el extra (desde el mes que viene)
      let budget = (month >= EXTRA_FROM_INDEX ? extraPerMonth : 0) + states.reduce((sum, s) => {
        const slot = s.schedule[month];
        return sum + (slot ? slot.principal + slot.interest : 0);
      }, 0);
      // Sin cronograma ni extra que alcance no hay cómo terminar
      if (month >= horizon && budget <= 0) break;

      // Primero la cuota de cada préstamo
      for (const s of states.filter(x => x.payoffIndex === null)) {
        const slot = s.schedule[month];
        const interest = slot && slot.balanceBefore > 0 ? slot.interest * (s.balance / slot.balanceBefore) : 0;
        const principal = Math.min(s.balance, slot?.principal ?? 0);
        s.interest += interest;
        s.balance -= principal;
        budget -= principal + interest;
        totalPaid += principal + interest;
        if (principal + interest > 0) pay(s, principal + interest);
      }

      // Lo que sobra va al préstamo prioritario, y al siguiente si lo cancela
      for (const s of DebtPayoffHelper.priority(states, strategy)) {
        if (budget <= 0) break;
        const payment = Math.min(budget, s.balance);
        s.balance -= payment;
        budget -= payment;
        totalPaid += payment;
        pay(s, payment);
      }

      const paidOffNow = new Set<number>();
      states.filter(s => s.payoffIndex === null && s.balance <= 0.5).forEach(s => {
        s.balance = 0;
        s.payoffIndex = month;
        paidOffNow.add(s.loan.loanId);
      });

      const payments = states
        .filter(s => (paid.get(s.loan.loanId) ?? 0) >= 0.5)
        .map(s => ({ loanId: s.loan.loanId, amount: Math.round(paid.get(s.loan.loanId)!), paidOff: paidOffNow.has(s.loan.loanId) }));
      if (payments.length > 0) {
        schedule.push({
          month: DebtPayoffHelper.shiftMonth(currentMonth, month),
          total: payments.reduce((sum, p) => sum + p.amount, 0),
          payments,
        });
      }
    }

    const finished = states
      .filter(s => s.payoffIndex !== null)
      .sort((a, b) => a.payoffIndex! - b.payoffIndex! || a.loan.name.localeCompare(b.loan.name));
    const lastIndex = finished.length === states.length && finished.length > 0 ? finished.at(-1)!.payoffIndex! : null;
    return {
      strategy,
      extraFromMonth: DebtPayoffHelper.shiftMonth(currentMonth, EXTRA_FROM_INDEX),
      schedule,
      debtFreeMonth: lastIndex === null ? null : DebtPayoffHelper.shiftMonth(currentMonth, lastIndex),
      months: lastIndex === null ? 0 : lastIndex + 1,
      totalInterest: Math.round(states.reduce((sum, s) => sum + s.interest, 0)),
      totalPaid: Math.round(totalPaid),
      loans: finished.map(s => ({
        loanId: s.loan.loanId,
        name: s.loan.name,
        payoffMonth: DebtPayoffHelper.shiftMonth(currentMonth, s.payoffIndex!),
        interest: Math.round(s.interest),
      })),
    };
  }

  // Orden en que va el extra: avalancha = tasa más alta; bola de nieve = saldo más chico
  private static priority(states: LoanState[], strategy: DebtPayoffStrategy): LoanState[] {
    const open = states.filter(s => s.payoffIndex === null && s.balance > 0);
    if (strategy === 'avalanche') {
      return open.sort((a, b) => b.effectiveRate - a.effectiveRate || a.balance - b.balance || a.loan.loanId - b.loan.loanId);
    }
    if (strategy === 'snowball') {
      return open.sort((a, b) => a.balance - b.balance || b.effectiveRate - a.effectiveRate || a.loan.loanId - b.loan.loanId);
    }
    return [];
  }

  private static toState(loan: DebtPayoffLoan, currentMonth: string): LoanState {
    const sorted = [...loan.installments].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const schedule: LoanState['schedule'] = [];
    sorted.forEach(i => {
      const index = Math.max(0, DebtPayoffHelper.monthsBetween(currentMonth, i.dueDate.slice(0, 7)));
      while (schedule.length <= index) schedule.push({ principal: 0, interest: 0, balanceBefore: 0 });
      const slot = schedule[index];
      const balanceBefore = Number(i.remainingBalance) + Number(i.principal);
      slot.balanceBefore = Math.max(slot.balanceBefore, balanceBefore);
      slot.principal += Number(i.principal);
      slot.interest += Number(i.interest);
    });
    const first = sorted[0];
    const balance = Number(first.remainingBalance) + Number(first.principal);
    const firstSlot = schedule.find(s => s.balanceBefore > 0);
    return {
      loan,
      schedule,
      balance,
      effectiveRate: firstSlot ? firstSlot.interest / firstSlot.balanceBefore : 0,
      interest: 0,
      payoffIndex: null,
    };
  }

  private static monthsBetween(from: string, to: string): number {
    const [fromYear, fromMonth] = from.split('-').map(Number);
    const [toYear, toMonth] = to.split('-').map(Number);
    return (toYear - fromYear) * 12 + (toMonth - fromMonth);
  }

  private static shiftMonth(month: string, delta: number): string {
    const [year, monthNumber] = month.split('-').map(Number);
    const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  }
}
