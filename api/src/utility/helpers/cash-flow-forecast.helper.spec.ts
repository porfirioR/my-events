import { CashFlowEventType } from '../enums';
import { CashFlowForecastHelper, CashFlowForecastInput } from './cash-flow-forecast.helper';

const input = (overrides: Partial<CashFlowForecastInput> = {}): CashFlowForecastInput => ({
  months: ['2027-01', '2027-02', '2027-03'],
  startDate: '2027-01-01',
  openingBalance: 1000,
  monthlyIncome: 500,
  monthlySpending: 300,
  monthlyEssentialExpense: 200,
  cushionGreenMonths: 6,
  cushionYellowMonths: 3,
  events: [],
  ...overrides,
});

describe('CashFlowForecastHelper', () => {
  it('chains each month from the previous closing with income minus spending', () => {
    const { months } = CashFlowForecastHelper.build(input());
    expect(months.map(m => [m.month, m.opening, m.closing])).toEqual([
      ['2027-01', 1000, 1200],
      ['2027-02', 1200, 1400],
      ['2027-03', 1400, 1600],
    ]);
  });

  it('subtracts loan payments and locked savings contributions and adds maturities and collections', () => {
    const { months } = CashFlowForecastHelper.build(input({
      events: [
        { date: '2027-01-10', type: CashFlowEventType.LoanPayment, name: 'Préstamo', amount: 100 },
        { date: '2027-01-20', type: CashFlowEventType.SavingsContribution, name: 'Programado', amount: 50 },
        { date: '2027-02-05', type: CashFlowEventType.SavingsMaturity, name: 'CDA', amount: 2000 },
        { date: '2027-02-15', type: CashFlowEventType.LentCollection, name: 'A un amigo', amount: 30 },
        { date: '2027-03-01', type: CashFlowEventType.RotatingPayout, name: 'Rueda', amount: 70 },
      ],
    }));
    expect(months[0]).toMatchObject({ debtPayments: 100, savingsContributions: 50, inflows: 0, closing: 1050 });
    expect(months[1]).toMatchObject({ inflows: 2030, closing: 3280 });
    expect(months[2]).toMatchObject({ inflows: 70, closing: 3550 });
    expect(months[1].events.map(e => e.name)).toEqual(['CDA', 'A un amigo']);
  });

  it('prorates the first month from the start date and ignores events before it', () => {
    const { months } = CashFlowForecastHelper.build(input({
      // 31 días: del 17 al 31 quedan 15
      startDate: '2027-01-17',
      events: [{ date: '2027-01-05', type: CashFlowEventType.LoanPayment, name: 'Ya pagada', amount: 999 }],
    }));
    expect(months[0]).toMatchObject({ income: Math.round(500 * 15 / 31), spending: Math.round(300 * 15 / 31), debtPayments: 0 });
    expect(months[1]).toMatchObject({ income: 500, spending: 300 });
  });

  it('marks red only when the balance goes negative and amber when the cushion is below the yellow threshold', () => {
    const { months, firstNegativeMonth, lowestMonth, lowestBalance } = CashFlowForecastHelper.build(input({
      openingBalance: 700,
      monthlyIncome: 0,
      monthlySpending: 0,
      events: [
        { date: '2027-02-10', type: CashFlowEventType.LoanPayment, name: 'Cuota', amount: 400 },
        { date: '2027-03-10', type: CashFlowEventType.LoanPayment, name: 'Cuota', amount: 400 },
      ],
    }));
    // 700 / 200 = 3,5 meses → bien; 300 / 200 = 1,5 → atención; −100 → no alcanza
    expect(months.map(m => [m.status, m.cushionMonths])).toEqual([['good', 3.5], ['warning', 1.5], ['bad', 0]]);
    expect(firstNegativeMonth).toBe('2027-03');
    expect(lowestMonth).toBe('2027-03');
    expect(lowestBalance).toBe(-100);
  });

  it('without income or spending data counts them as zero and has no cushion without essential expense', () => {
    const { months } = CashFlowForecastHelper.build(input({ monthlyIncome: null, monthlySpending: null, monthlyEssentialExpense: null }));
    expect(months.map(m => m.closing)).toEqual([1000, 1000, 1000]);
    expect(months[0]).toMatchObject({ cushionMonths: null, status: 'good' });
  });

  it('builds the month keys across the year', () => {
    expect(CashFlowForecastHelper.monthsFrom('2026-11-20', 3)).toEqual(['2026-11', '2026-12', '2027-01']);
    expect(CashFlowForecastHelper.monthEnd('2028-02')).toBe('2028-02-29');
  });
});
