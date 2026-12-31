import { YearInReviewHelper, YearInReviewInput } from './year-in-review.helper';

const months = (year: number, values: number[], liabilities: number[] = []) =>
  values.map((total, index) => ({ month: `${year}-${String(index + 1).padStart(2, '0')}`, total, liabilities: liabilities[index] ?? 0 }));

const spendingMonths = (year: number, consumption: number[]) =>
  consumption.map((amount, index) => ({ month: `${year}-${String(index + 1).padStart(2, '0')}`, consumption: amount, movementCount: amount > 0 ? 5 : 0 }));

const baseInput = (overrides: Partial<YearInReviewInput> = {}): YearInReviewInput => ({
  year: 2026,
  today: '2027-01-02',
  netWorthPoints: [
    { month: '2025-12', total: 10_000_000, liabilities: 4_000_000 },
    ...months(2026, [10_500_000, 11_000_000, 10_800_000, 11_500_000, 12_000_000, 12_000_000, 12_200_000, 12_400_000, 12_600_000, 12_800_000, 13_000_000, 13_500_000],
      [3_800_000, 3_600_000, 3_400_000, 3_200_000, 3_000_000, 2_800_000, 2_600_000, 2_400_000, 2_200_000, 2_000_000, 1_800_000, 1_000_000]),
  ],
  firstBalanceMonth: '2025-06',
  savingsMovements: [
    { date: '2025-12-20', amount: 999, movementType: 1 },
    { date: '2026-02-10', amount: 500_000, movementType: 1 },
    { date: '2026-07-10', amount: 700_000, movementType: 1 },
    { date: '2026-08-01', amount: 200_000, movementType: 2 },
  ],
  payouts: [{ name: 'CDA', date: '2026-09-15', amount: 5_400_000, gain: 400_000 }],
  loanPayments: [{ date: '2026-03-05', amount: 300_000 }, { date: '2026-04-05', amount: 300_000 }, { date: '2025-12-05', amount: 300_000 }],
  finishedLoans: [{ name: 'Auto', date: '2026-12-05' }, { name: 'Viejo', date: '2025-05-01' }],
  spending: null,
  health: null,
  ...overrides,
});

describe('YearInReviewHelper', () => {
  it('usa los mismos puntos de la evolución del patrimonio: del cierre de diciembre anterior al de diciembre', () => {
    const review = YearInReviewHelper.build(baseInput());

    expect(review.inProgress).toBe(false);
    expect(review.netWorth).toMatchObject({
      startMonth: '2025-12', start: 10_000_000, endMonth: '2026-12', end: 13_500_000, change: 3_500_000, changePercentage: 35, partial: false,
    });
    expect(review.netWorth!.bestMonth).toEqual({ month: '2026-04', change: 700_000 });
    expect(review.netWorth!.worstMonth).toEqual({ month: '2026-03', change: -200_000 });
  });

  it('si empezó a cargar saldos en el año, parte de ese mes y lo dice', () => {
    const review = YearInReviewHelper.build(baseInput({ firstBalanceMonth: '2026-05' }));

    expect(review.netWorth).toMatchObject({ startMonth: '2026-05', start: 12_000_000, change: 1_500_000, partial: true });
  });

  it('sin saldos cargados no hay sección de patrimonio', () => {
    expect(YearInReviewHelper.build(baseInput({ firstBalanceMonth: null })).netWorth).toBeNull();
  });

  it('el año en curso va hasta hoy', () => {
    const review = YearInReviewHelper.build(baseInput({ today: '2026-06-20' }));

    expect(review.inProgress).toBe(true);
    expect(review.lastMonth).toBe('2026-06');
    expect(review.netWorth).toMatchObject({ endMonth: '2026-06', end: 12_000_000 });
    expect(review.savings!.contributed).toBe(500_000);
    expect(review.debts!.end).toBe(2_800_000);
  });

  it('cuenta solo lo del año: aportes, retiros, cobros y cuotas', () => {
    const review = YearInReviewHelper.build(baseInput());

    expect(review.savings).toMatchObject({ contributed: 1_200_000, withdrawn: 200_000, payoutTotal: 5_400_000, gain: 400_000 });
    expect(review.debts).toMatchObject({ paid: 600_000, paymentCount: 2, start: 4_000_000, end: 1_000_000, reduction: 3_000_000 });
    expect(review.debts!.finishedLoans).toEqual([{ name: 'Auto', date: '2026-12-05' }]);
  });

  it('sin MyMoney no hay sección de gastos', () => {
    expect(YearInReviewHelper.build(baseInput()).spending).toBeNull();
  });

  it('gastos: total, top 5, mes de mayor gasto, meses faltantes y comparación con los mismos meses del año anterior', () => {
    const review = YearInReviewHelper.build(baseInput({
      spending: {
        months: spendingMonths(2026, [100, 200, 300, 0, 100, 100, 100, 100, 100, 100, 100, 600]),
        previousYearMonths: spendingMonths(2025, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 100, 400]),
        categories: [
          { name: 'Food', amount: 500 }, { name: 'Gas', amount: 400 }, { name: 'Car', amount: 300 },
          { name: 'Health', amount: 200 }, { name: 'Pets', amount: 100 }, { name: 'Others', amount: 500 / 10 }, { name: 'Zero', amount: 0 },
        ],
      },
    }));

    const spending = review.spending!;
    expect(spending.total).toBe(1900);
    expect(spending.missingMonths).toEqual(['2026-04']);
    expect(spending.topMonth).toEqual({ month: '2026-12', amount: 600 });
    expect(spending.topCategories.map(c => c.name)).toEqual(['Food', 'Gas', 'Car', 'Health', 'Pets']);
    expect(spending.topCategories[0].percentage).toBe(26.3);
    expect(spending.previousYear).toEqual({ total: 500, change: 200, changePercentage: 40, months: 2 });
  });

  it('frases de cierre en lenguaje simple', () => {
    const review = YearInReviewHelper.build(baseInput());

    const [netWorth, loans, savings] = YearInReviewHelper.closing(review, 'es');
    expect(netWorth).toMatch(/^Este año tu patrimonio creció .*3\.500\.000/);
    expect(loans).toBe('Terminaste de pagar un préstamo.');
    expect(savings).toMatch(/^Aportaste .*1\.200\.000/);
  });

  it('sin nada para contar el resumen está vacío', () => {
    const review = YearInReviewHelper.build(baseInput({
      netWorthPoints: [], firstBalanceMonth: null, savingsMovements: [], payouts: [], loanPayments: [], finishedLoans: [],
    }));

    expect(YearInReviewHelper.isEmpty(review)).toBe(true);
  });

  it('el email escapa los nombres y enlaza a la pantalla del año', () => {
    const review = YearInReviewHelper.build(baseInput({ finishedLoans: [{ name: '<b>Auto</b>', date: '2026-12-05' }] }));

    const email = YearInReviewHelper.render({ language: 'es', userName: 'Ana', reviewUrl: 'https://app/year-in-review/2026', review });
    expect(email.subject).toBe('Tu 2026 en números');
    expect(email.html).toContain('&lt;b&gt;Auto&lt;/b&gt;');
    expect(email.html).not.toContain('<b>Auto</b>');
    expect(email.html).toContain('https://app/year-in-review/2026');
  });
});
