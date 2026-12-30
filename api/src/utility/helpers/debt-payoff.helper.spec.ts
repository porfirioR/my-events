import { DebtPayoffHelper, DebtPayoffInstallment, DebtPayoffLoan } from './debt-payoff.helper';

// Cronograma francés: cuota fija, interés sobre el saldo
const french = (loanId: number, name: string, principal: number, annualRate: number, count: number, firstDue: string): DebtPayoffLoan => {
  const r = annualRate / 100 / 12;
  const payment = r === 0 ? principal / count : (principal * r) / (1 - Math.pow(1 + r, -count));
  const [year, month] = firstDue.split('-').map(Number);
  const installments: DebtPayoffInstallment[] = [];
  let balance = principal;
  for (let i = 0; i < count; i++) {
    const interest = balance * r;
    const capital = i === count - 1 ? balance : payment - interest;
    balance -= capital;
    const due = new Date(Date.UTC(year, month - 1 + i, 10));
    installments.push({ dueDate: due.toISOString().slice(0, 10), principal: capital, interest, remainingBalance: Math.max(balance, 0) });
  }
  return { loanId, name, annualRatePercentage: annualRate, installments };
};

const LOANS = [
  french(1, 'Tarjeta', 3_000_000, 36, 12, '2027-01-10'), // tasa alta, saldo chico
  french(2, 'Auto', 20_000_000, 12, 36, '2027-01-10'),   // tasa baja, saldo grande
  french(3, 'Personal', 8_000_000, 24, 24, '2027-01-10'),
];
const scheduledInterest = (loans: DebtPayoffLoan[]) =>
  Math.round(loans.flatMap(l => l.installments).reduce((sum, i) => sum + i.interest, 0));

describe('DebtPayoffHelper', () => {
  it('con extra 0 termina en el último vencimiento y paga el interés del cronograma', () => {
    for (const strategy of ['current', 'avalanche', 'snowball'] as const) {
      const result = DebtPayoffHelper.simulate(LOANS, 0, strategy, '2027-01');
      expect(result.debtFreeMonth).toBe('2029-12');
      expect(result.months).toBe(36);
      expect(result.totalInterest).toBe(scheduledInterest(LOANS));
      expect(result.loans.map(l => [l.name, l.payoffMonth])).toEqual([
        ['Tarjeta', '2027-12'], ['Personal', '2028-12'], ['Auto', '2029-12'],
      ]);
    }
  });

  it('con extra termina antes y paga menos interés; la avalancha nunca paga más que la bola de nieve', () => {
    const current = DebtPayoffHelper.simulate(LOANS, 1_000_000, 'current', '2027-01');
    const avalanche = DebtPayoffHelper.simulate(LOANS, 1_000_000, 'avalanche', '2027-01');
    const snowball = DebtPayoffHelper.simulate(LOANS, 1_000_000, 'snowball', '2027-01');
    expect(current.totalInterest).toBe(scheduledInterest(LOANS)); // la referencia ignora el extra
    expect(avalanche.months).toBeLessThan(current.months);
    expect(avalanche.totalInterest).toBeLessThan(current.totalInterest);
    expect(avalanche.totalInterest).toBeLessThanOrEqual(snowball.totalInterest);
    expect(snowball.totalInterest).toBeLessThan(current.totalInterest);
  });

  it('la avalancha ataca primero la tasa más alta y la bola de nieve el saldo más chico', () => {
    const loans = [
      french(1, 'Chica barata', 2_000_000, 10, 24, '2027-01-10'),
      french(2, 'Grande cara', 10_000_000, 40, 24, '2027-01-10'),
    ];
    const avalanche = DebtPayoffHelper.simulate(loans, 300_000, 'avalanche', '2027-01');
    const snowball = DebtPayoffHelper.simulate(loans, 300_000, 'snowball', '2027-01');
    const monthOf = (result: typeof avalanche, name: string) => result.loans.find(l => l.name === name)!.payoffMonth;
    expect(avalanche.loans[0].name).toBe('Grande cara');
    expect(snowball.loans[0].name).toBe('Chica barata');
    expect(monthOf(avalanche, 'Grande cara') < monthOf(snowball, 'Grande cara')).toBe(true);
    expect(avalanche.totalInterest).toBeLessThan(snowball.totalInterest);
  });

  it('un préstamo sin interés y sin cuotas pendientes no rompe el cálculo', () => {
    const loans = [french(1, 'Familiar', 1_200_000, 0, 12, '2027-01-05'), { loanId: 9, name: 'Vacío', annualRatePercentage: 0, installments: [] }];
    const result = DebtPayoffHelper.simulate(loans, 300_000, 'avalanche', '2027-01');
    expect(result.totalInterest).toBe(0);
    expect(result.loans.map(l => l.name)).toEqual(['Familiar']);
    // Enero solo la cuota (el extra empieza el mes que viene), después 100.000 + 300.000 por mes
    expect(result.debtFreeMonth).toBe('2027-04');
  });

  it('el extra empieza el mes que viene y el detalle mes a mes suma lo pagado', () => {
    const loans = [french(1, 'Chica', 400_000, 0, 2, '2027-01-10'), french(2, 'Grande', 1_200_000, 0, 6, '2027-01-10')];
    const result = DebtPayoffHelper.simulate(loans, 500_000, 'snowball', '2027-01');
    expect(result.extraFromMonth).toBe('2027-02');
    expect(result.schedule.map(m => [m.month, m.total, m.payments.map(p => [p.loanId, p.amount, p.paidOff])])).toEqual([
      ['2027-01', 400_000, [[1, 200_000, false], [2, 200_000, false]]],
      // 900.000: 200.000 cierran la chica y el resto va a la grande
      ['2027-02', 900_000, [[1, 200_000, true], [2, 700_000, false]]],
      ['2027-03', 300_000, [[2, 300_000, true]]],
    ]);
    expect(result.schedule.reduce((sum, m) => sum + m.total, 0)).toBe(result.totalPaid);
  });

  it('sin deudas no hay fecha', () => {
    expect(DebtPayoffHelper.simulate([], 500_000, 'snowball', '2027-01')).toMatchObject({ debtFreeMonth: null, months: 0, totalInterest: 0, loans: [] });
  });
});
