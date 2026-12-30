import { MYMONEY_MAX_ISSUES, MyMoneyExportHelper } from './mymoney-export.helper';

const validExport = () => ({
  format: 'mymoney-export',
  version: 2,
  exportedAt: '2026-11-07T19:44:00.000Z',
  timezone: 'America/Asuncion',
  currency: 'PYG',
  from: '2026-01-01',
  to: '2026-03-31',
  categories: [
    { id: 'cat-salary', name: 'Salario', type: 'income', active: true },
    { id: 'cat-food', name: 'Comida', type: 'expense', active: true },
    { id: 'cat-old', name: 'Vieja', type: 'expense', active: false },
  ],
  movements: [
    { id: 'm1', date: '2026-01-05', type: 'income', categoryId: 'cat-salary', amount: 5000000, memorandum: 'Enero' },
    { id: 'm2', date: '2026-01-31', type: 'expense', categoryId: 'cat-food', amount: 150000, memorandum: ' super ' },
    { id: 'm3', date: '2026-03-01', type: 'expense', categoryId: 'cat-old', amount: 50000, memorandum: '' },
    { id: 'm4', date: '2026-03-31', type: 'expense', categoryId: 'cat-food', amount: 20000, memorandum: '' },
  ],
  relatedGroups: [
    { id: 'g1', name: 'Viaje', progressType: 'expense', totalAmount: 170000, movementIds: ['m2', 'm4'] },
  ],
});

// Lo mismo más un CDA con aportes, un retiro (que ya incluye el rendimiento) y rendimientos
const v2Export = () => {
  const raw: any = validExport();
  raw.categories.push({ id: 'cat-cda', name: 'CDA', type: 'saving', active: true, earnsInterest: true });
  raw.movements.push(
    { id: 's1', date: '2026-01-02', type: 'saving', categoryId: 'cat-cda', amount: 1000000, memorandum: 'CDA', direction: 'deposit' },
    { id: 's2', date: '2026-02-02', type: 'saving', categoryId: 'cat-cda', amount: 1050000, memorandum: 'CDA', direction: 'withdrawal' },
    { id: 's3', date: '2026-02-02', type: 'saving', categoryId: 'cat-cda', amount: 50000, memorandum: 'CDA', direction: 'yield' },
    { id: 's4', date: '2026-03-02', type: 'saving', categoryId: 'cat-cda', amount: 300000, memorandum: 'CDA 2' },
    { id: 's5', date: '2026-03-30', type: 'saving', categoryId: 'cat-cda', amount: -10000, memorandum: 'CDA 2', direction: 'yield' },
  );
  return raw;
};

const noSavings = { savingCount: 0, savingDeposit: 0, savingWithdrawal: 0, savingYield: 0 };

const codes = (raw: unknown) => {
  const result = MyMoneyExportHelper.parse(raw);
  return result.errors.map(e => `${e.code}@${e.path}`);
};

describe('MyMoneyExportHelper', () => {
  describe('parse', () => {
    it('acepta un export válido y normaliza los textos', () => {
      const result = MyMoneyExportHelper.parse(validExport());
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
      expect(result.warnings).toEqual([]);
      expect(result.data!.movements).toHaveLength(4);
      expect(result.data!.movements[1].memorandum).toBe('super');
      expect(result.data!.categories[2].active).toBe(false);
      expect(result.data!.relatedGroups[0].movementIds).toEqual(['m2', 'm4']);
    });

    it('parseText acepta BOM y rechaza JSON inválido', () => {
      expect(MyMoneyExportHelper.parseText('﻿' + JSON.stringify(validExport())).valid).toBe(true);
      const result = MyMoneyExportHelper.parseText('{ no es json');
      expect(result.valid).toBe(false);
      expect(result.errors).toEqual([{ code: 'invalidJson', path: '' }]);
    });

    it('rechaza algo que no es un objeto', () => {
      expect(codes([1, 2])).toEqual(['notAnObject@']);
      expect(codes(null)).toEqual(['notAnObject@']);
    });

    it('rechaza otro formato sin validar el resto', () => {
      const result = MyMoneyExportHelper.parse({ ...validExport(), format: 'otro', currency: 'USD' });
      expect(result.errors).toEqual([{ code: 'invalidFormat', path: 'format', params: { value: '"otro"', expected: 'mymoney-export' } }]);
    });

    it('rechaza otra versión: MyMoney ya solo emite la 2', () => {
      [1, 3].forEach(version => {
        const result = MyMoneyExportHelper.parse({ ...validExport(), version });
        expect(result.errors).toEqual([{ code: 'unsupportedVersion', path: 'version', params: { value: String(version), expected: 2 } }]);
      });
    });

    it('acepta ahorros con dirección (deposit por defecto) y earnsInterest', () => {
      const result = MyMoneyExportHelper.parse(v2Export());
      expect(result.valid).toBe(true);
      expect(result.data!.categories.find(c => c.id === 'cat-cda')).toEqual({ id: 'cat-cda', name: 'CDA', type: 'saving', active: true, earnsInterest: true });
      expect(result.data!.categories.find(c => c.id === 'cat-food')!.earnsInterest).toBe(false);
      expect(result.data!.movements.map(m => [m.id, m.direction])).toEqual([
        ['m1', null], ['m2', null], ['m3', null], ['m4', null],
        ['s1', 'deposit'], ['s2', 'withdrawal'], ['s3', 'yield'], ['s4', 'deposit'], ['s5', 'yield'],
      ]);
    });

    it('lee el tope mensual opcional de las categorías de gasto (#309)', () => {
      const raw: any = validExport();
      raw.categories[0].budget = 100000; // ingreso: se ignora
      raw.categories[1].budget = 800000;
      raw.categories[2].budget = 0;      // 0 = sin tope
      raw.categories.push({ id: 'cat-fuel', name: 'Combustible', type: 'expense', active: true, budget: null });
      const result = MyMoneyExportHelper.parse(raw);
      expect(result.valid).toBe(true);
      expect(result.data!.categories.map(c => [c.id, c.budget])).toEqual([
        ['cat-salary', undefined], ['cat-food', 800000], ['cat-old', null], ['cat-fuel', null],
      ]);
      // Un export sin el campo no lo trae: no se toca lo guardado
      expect(MyMoneyExportHelper.parse(validExport()).data!.categories.every(c => !('budget' in c))).toBe(true);
    });

    it('rechaza un tope que no es un entero mayor o igual a cero', () => {
      const raw: any = validExport();
      raw.categories[1].budget = -5;
      raw.categories[2].budget = '1000';
      const result = MyMoneyExportHelper.parse(raw);
      expect(result.valid).toBe(false);
      expect((result.errors as { path: string }[]).filter(e => e.path.endsWith('.budget'))).toEqual([
        { code: 'invalidAmount', path: 'categories[1].budget', params: { value: '-5' } },
        { code: 'invalidAmount', path: 'categories[2].budget', params: { value: expect.any(String) } },
      ]);
    });

    it('valida dirección y monto de los ahorros (un rendimiento puede ser cero o negativo)', () => {
      const raw: any = v2Export();
      raw.relatedGroups = [];
      raw.movements = [
        { id: 'a', date: '2026-01-10', type: 'saving', categoryId: 'cat-cda', amount: 100, memorandum: '', direction: 'interest' },
        { id: 'b', date: '2026-01-10', type: 'saving', categoryId: 'cat-cda', amount: -100, memorandum: '', direction: 'withdrawal' },
        { id: 'c', date: '2026-01-10', type: 'saving', categoryId: 'cat-cda', amount: 0, memorandum: '', direction: 'yield' },
        { id: 'd', date: '2026-01-10', type: 'expense', categoryId: 'cat-food', amount: 100, memorandum: '', direction: 'deposit' },
        { id: 'e', date: '2026-01-10', type: 'saving', categoryId: 'cat-cda', amount: -100, memorandum: '', direction: 'yield' },
      ];
      expect(codes(raw)).toEqual([
        'invalidDirection@movements[0].direction',
        'invalidAmount@movements[1].amount',
        'unexpectedDirection@movements[3].direction',
      ]);
    });

    it('rechaza otra moneda y campos obligatorios faltantes', () => {
      const raw: any = { ...validExport(), currency: 'USD' };
      delete raw.timezone;
      delete raw.movements;
      expect(codes(raw)).toEqual(['invalidCurrency@currency', 'required@timezone', 'required@movements', 'unknownMovement@relatedGroups[0].movementIds[0]', 'unknownMovement@relatedGroups[0].movementIds[1]']);
    });

    it('valida fechas y rango', () => {
      expect(codes({ ...validExport(), from: '2026-02-30' })).toContain('invalidDate@from');
      expect(codes({ ...validExport(), to: '31/03/2026' })).toContain('invalidDate@to');
      expect(codes({ ...validExport(), from: '2026-04-01' })).toEqual(['invalidRange@from']);
    });

    it('valida cada movimiento', () => {
      const raw = validExport();
      raw.movements = [
        { id: 'a', date: '2026-01-10', type: 'expense', categoryId: 'cat-food', amount: 1500.5, memorandum: '' },
        { id: 'b', date: '2026-01-10', type: 'expense', categoryId: 'cat-food', amount: -10, memorandum: '' },
        { id: 'c', date: '2026-01-10', type: 'expense', categoryId: 'cat-food', amount: '100' as any, memorandum: '' },
        { id: 'd', date: '2026-04-01', type: 'expense', categoryId: 'cat-food', amount: 100, memorandum: '' },
        { id: 'e', date: '2026-01-10', type: 'transfer' as any, categoryId: 'cat-food', amount: 100, memorandum: '' },
        { id: 'f', date: '2026-01-10', type: 'expense', categoryId: 'no-existe', amount: 100, memorandum: '' },
        { id: 'a', date: '2026-01-10', type: 'expense', categoryId: 'cat-food', amount: 100, memorandum: '' },
        { id: '', date: '2026-1-10', type: 'expense', categoryId: 'cat-food', amount: 0, memorandum: '' },
      ];
      raw.relatedGroups = [];
      expect(codes(raw)).toEqual([
        'invalidAmount@movements[0].amount',
        'invalidAmount@movements[1].amount',
        'invalidAmount@movements[2].amount',
        'dateOutOfRange@movements[3].date',
        'invalidType@movements[4].type',
        'unknownCategory@movements[5].categoryId',
        'duplicateId@movements[6].id',
        'required@movements[7].id',
        'invalidDate@movements[7].date',
        'invalidAmount@movements[7].amount',
      ]);
    });

    it('valida categorías y grupos', () => {
      const raw = validExport();
      raw.categories.push({ id: 'cat-food', name: '', type: 'gasto' as any, active: true });
      raw.relatedGroups.push({ id: 'g1', name: 'Repetido', progressType: 'expense', totalAmount: -1, movementIds: ['zzz'] });
      expect(codes(raw)).toEqual([
        'duplicateId@categories[3].id',
        'required@categories[3].name',
        'invalidType@categories[3].type',
        'duplicateId@relatedGroups[1].id',
        'invalidTotal@relatedGroups[1].totalAmount',
        'unknownMovement@relatedGroups[1].movementIds[0]',
      ]);
    });

    it('avisa sin rechazar si el tipo del movimiento no coincide con el de la categoría', () => {
      const raw = validExport();
      raw.movements[1].type = 'income';
      const result = MyMoneyExportHelper.parse(raw);
      expect(result.valid).toBe(true);
      expect(result.warnings).toEqual([
        { code: 'categoryTypeMismatch', path: 'movements[1].categoryId', params: { value: 'Comida', type: 'income', categoryType: 'expense' } },
      ]);
    });

    it('corta la lista de errores y dice cuántos quedaron afuera', () => {
      const raw = validExport();
      raw.relatedGroups = [];
      raw.movements = Array.from({ length: MYMONEY_MAX_ISSUES + 5 }, (_, i) =>
        ({ id: `x${i}`, date: '2026-01-10', type: 'expense', categoryId: 'cat-food', amount: 0, memorandum: '' }));
      const result = MyMoneyExportHelper.parse(raw);
      expect(result.errors).toHaveLength(MYMONEY_MAX_ISSUES + 1);
      expect(result.errors[MYMONEY_MAX_ISSUES]).toEqual({ code: 'tooManyIssues', path: '', params: { count: 5 } });
    });
  });

  describe('summarize', () => {
    it('totaliza por mes (incluye meses vacíos) y por categoría', () => {
      const result = MyMoneyExportHelper.parse(validExport());
      const summary = MyMoneyExportHelper.summarize(result.data!);

      expect(summary.totals).toEqual({ movementCount: 4, incomeCount: 1, expenseCount: 3, income: 5000000, expense: 220000, ...noSavings, net: 4780000 });
      expect(summary.months).toEqual([
        { month: '2026-01', movementCount: 2, incomeCount: 1, expenseCount: 1, income: 5000000, expense: 150000, ...noSavings, net: 4850000 },
        { month: '2026-02', movementCount: 0, incomeCount: 0, expenseCount: 0, income: 0, expense: 0, ...noSavings, net: 0 },
        { month: '2026-03', movementCount: 2, incomeCount: 0, expenseCount: 2, income: 0, expense: 70000, ...noSavings, net: -70000 },
      ]);
      expect(summary.categories.map(c => [c.id, c.movementCount, c.total])).toEqual([
        ['cat-food', 2, 170000],
        ['cat-old', 1, 50000],
        ['cat-salary', 1, 5000000],
      ]);
      expect(summary.relatedGroupCount).toBe(1);
    });

    it('separa aportes, retiros y rendimientos; el neto descuenta aportes y suma retiros', () => {
      const summary = MyMoneyExportHelper.summarize(MyMoneyExportHelper.parse(v2Export()).data!);
      expect(summary.totals).toEqual({
        movementCount: 9,
        incomeCount: 1,
        expenseCount: 3,
        income: 5000000,
        expense: 220000,
        savingCount: 5,
        savingDeposit: 1300000,
        savingWithdrawal: 1050000,
        savingYield: 40000,
        net: 4780000 - 1300000 + 1050000,
      });
      const cda = summary.categories.find(c => c.id === 'cat-cda')!;
      expect([cda.movementCount, cda.deposited, cda.withdrawn, cda.yielded, cda.total]).toEqual([5, 1300000, 1050000, 40000, 250000]);
    });

    it('un export sin movimientos da todos los meses en cero', () => {
      const raw = { ...validExport(), movements: [], relatedGroups: [] };
      const summary = MyMoneyExportHelper.summarize(MyMoneyExportHelper.parse(raw).data!);
      expect(summary.months.map(m => m.month)).toEqual(['2026-01', '2026-02', '2026-03']);
      expect(summary.totals.movementCount).toBe(0);
    });
  });

  describe('monthsBetween', () => {
    it('cruza años', () => {
      expect(MyMoneyExportHelper.monthsBetween('2025-11-15', '2026-02-01')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
      expect(MyMoneyExportHelper.monthsBetween('2026-05-01', '2026-05-31')).toEqual(['2026-05']);
    });
  });
});
