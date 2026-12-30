import { BudgetHelper, BudgetInput, BudgetRow, BudgetSource } from './budget.helper';

const own = (categoryExternalId: string, validFrom: string, amount: number | null): BudgetRow =>
  ({ categoryExternalId, source: BudgetSource.MyEvents, validFrom, amount });
const myMoney = (categoryExternalId: string, validFrom: string, amount: number): BudgetRow =>
  ({ categoryExternalId, source: BudgetSource.MyMoney, validFrom, amount });

const input = (overrides: Partial<BudgetInput> = {}): BudgetInput => ({
  month: '2026-12',
  categories: [
    { categoryExternalId: 'super', name: 'Supermercado', isEssential: true },
    { categoryExternalId: 'food', name: 'Comida afuera', isEssential: false },
    { categoryExternalId: 'fuel', name: 'Combustible', isEssential: true },
  ],
  spentByCategory: new Map([['super', 900_000], ['food', 450_000], ['fuel', 100_000]]),
  rows: [],
  historyByCategory: new Map(),
  ...overrides,
});

describe('BudgetHelper', () => {
  describe('effective', () => {
    it('usa la última fila vigente en el mes: cambiar el tope no altera los meses anteriores', () => {
      const rows = [own('super', '2026-10-01', 800_000), own('super', '2026-12-01', 1_000_000)];
      expect(BudgetHelper.effective(rows, 'super', '2026-09').amount).toBeNull();
      expect(BudgetHelper.effective(rows, 'super', '2026-11').amount).toBe(800_000);
      expect(BudgetHelper.effective(rows, 'super', '2027-03').amount).toBe(1_000_000);
    });

    it('sin tope propio usa el de MyMoney', () => {
      expect(BudgetHelper.effective([myMoney('super', '2026-11-01', 700_000)], 'super', '2026-12'))
        .toEqual({ amount: 700_000, origin: 'myMoney', myMoneyAmount: 700_000 });
    });

    it('el tope de my-events gana sobre el de MyMoney, y también un "sin tope" (0)', () => {
      const rows = [myMoney('super', '2026-11-01', 700_000), own('super', '2026-12-01', 900_000)];
      expect(BudgetHelper.effective(rows, 'super', '2026-12')).toEqual({ amount: 900_000, origin: 'myEvents', myMoneyAmount: 700_000 });
      expect(BudgetHelper.effective([...rows, own('super', '2027-01-01', 0)], 'super', '2027-01'))
        .toEqual({ amount: null, origin: 'myEvents', myMoneyAmount: 700_000 });
    });

    it('null en my-events vuelve a usar el de MyMoney desde ese mes', () => {
      const rows = [myMoney('super', '2026-11-01', 700_000), own('super', '2026-11-01', 900_000), own('super', '2027-01-01', null)];
      expect(BudgetHelper.effective(rows, 'super', '2026-12').origin).toBe('myEvents');
      expect(BudgetHelper.effective(rows, 'super', '2027-01')).toEqual({ amount: 700_000, origin: 'myMoney', myMoneyAmount: 700_000 });
    });
  });

  it('marca dentro (< 80 %), cerca del tope (80–100 %) y excedido (> 100 %)', () => {
    expect(BudgetHelper.status(790, 1000)).toBe('good');
    expect(BudgetHelper.status(800, 1000)).toBe('warning');
    expect(BudgetHelper.status(1000, 1000)).toBe('warning');
    expect(BudgetHelper.status(1001, 1000)).toBe('bad');
    expect(BudgetHelper.status(5000, null)).toBeNull();
  });

  it('sugiere el promedio redondeado hacia arriba a 10.000', () => {
    expect(BudgetHelper.suggestion([812_000, 790_500, 905_000])).toBe(840_000);
    expect(BudgetHelper.suggestion([])).toBeNull();
    expect(BudgetHelper.suggestion([0, 0])).toBeNull();
  });

  describe('planMyMoneySync', () => {
    it('guarda solo los topes que cambiaron, desde el mes del export', () => {
      const rows = [myMoney('super', '2026-10-01', 700_000), myMoney('food', '2026-10-01', 300_000)];
      expect(BudgetHelper.planMyMoneySync(rows, [
        { categoryExternalId: 'super', budget: 700_000 }, // igual
        { categoryExternalId: 'food', budget: 350_000 },  // cambió
        { categoryExternalId: 'fuel', budget: 200_000 },  // nuevo
      ], '2026-12')).toEqual([
        { categoryExternalId: 'food', validFrom: '2026-12-01', amount: 350_000 },
        { categoryExternalId: 'fuel', validFrom: '2026-12-01', amount: 200_000 },
      ]);
    });

    it('un tope que se quitó en MyMoney guarda 0; sin tope nunca, no guarda nada', () => {
      const rows = [myMoney('super', '2026-10-01', 700_000)];
      expect(BudgetHelper.planMyMoneySync(rows, [
        { categoryExternalId: 'super', budget: null },
        { categoryExternalId: 'food', budget: null },
      ], '2026-12')).toEqual([{ categoryExternalId: 'super', validFrom: '2026-12-01', amount: 0 }]);
    });

    it('un export que no trae el tope (versión vieja de MyMoney) no toca nada', () => {
      expect(BudgetHelper.planMyMoneySync([myMoney('super', '2026-10-01', 700_000)], [{ categoryExternalId: 'super', budget: undefined }], '2026-12')).toEqual([]);
    });
  });

  it('arma el mes: primero las categorías con tope (las más pasadas arriba) y los totales', () => {
    const result = BudgetHelper.build(input({
      rows: [own('super', '2026-01-01', 1_000_000), myMoney('food', '2026-01-01', 400_000)],
    }));
    expect(result.categories.map(c => [c.categoryExternalId, c.status, c.origin])).toEqual([
      ['food', 'bad', 'myMoney'],       // 112,5 %
      ['super', 'warning', 'myEvents'], // 90 %
      ['fuel', null, null],             // sin tope
    ]);
    expect(result.categories[0]).toMatchObject({ amount: 400_000, spent: 450_000, remaining: -50_000, percentage: 112.5 });
    expect(result).toMatchObject({
      totalBudget: 1_400_000,
      budgetedSpent: 1_350_000,
      unbudgetedSpent: 100_000,
      totalSpent: 1_450_000,
      overBudgetCount: 1,
      status: 'warning',
    });
  });

  it('sin topes no hay estado general; las categorías sin gasto aparecen en cero', () => {
    const result = BudgetHelper.build(input({ spentByCategory: new Map() }));
    expect(result.status).toBeNull();
    expect(result.totalSpent).toBe(0);
    expect(result.categories.every(c => c.spent === 0 && c.amount === null)).toBe(true);
  });

  it('incluye el gasto de una categoría que ya no está en el mapeo', () => {
    const result = BudgetHelper.build(input({ spentByCategory: new Map([['old', 50_000]]) }));
    expect(result.categories.find(c => c.categoryExternalId === 'old')).toMatchObject({ name: 'old', spent: 50_000 });
  });
});
