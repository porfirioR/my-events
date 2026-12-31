import { RecurringExpenseHelper, RecurringMovement } from './recurring-expense.helper';

const mov = (date: string, amount: number, note = '', categoryExternalId = 'ent'): RecurringMovement => ({ date, amount, note, categoryExternalId });
const monthly = (months: string[], amount: number, note: string, day = '15', categoryExternalId = 'ent') =>
  months.map(month => mov(`${month}-${day}`, amount, note, categoryExternalId));

describe('RecurringExpenseHelper', () => {
  it('normaliza descripciones: sin números, tildes ni signos', () => {
    expect(RecurringExpenseHelper.normalize('  Netflix #4521 - Dic/2026 ')).toBe('netflix dic');
    expect(RecurringExpenseHelper.normalize('Mbareté Porã')).toBe('mbarete pora');
    expect(RecurringExpenseHelper.key('c1', 'GYM 10/2026')).toBe('c1|gym');
  });

  it('el nombre sugerido saca números de cuota y empieza con mayúscula', () => {
    expect(RecurringExpenseHelper.suggestedName('Seguro 10/10')).toBe('Seguro');
    expect(RecurringExpenseHelper.suggestedName('claude')).toBe('Claude');
    expect(RecurringExpenseHelper.suggestedName('Disney+')).toBe('Disney+');
    expect(RecurringExpenseHelper.suggestedName('Factura nº 4521 - ANDE')).toBe('Factura - ANDE');
    expect(RecurringExpenseHelper.suggestedName('  ')).toBe('');
  });

  it('una suscripción con monto fijo aparece tras 3 meses importados', () => {
    const result = RecurringExpenseHelper.detect(monthly(['2026-10', '2026-11', '2026-12'], 54_000, 'Spotify'), '2026-12');
    expect(result).toEqual([expect.objectContaining({
      key: 'ent|spotify', note: 'Spotify', averageAmount: 54_000, lastAmount: 54_000, lastDate: '2026-12-15',
      usualDay: 15, monthsSeen: ['2026-10', '2026-11', '2026-12'], increase: null,
    })]);
  });

  it('con solo 2 de los últimos 4 meses no es recurrente', () => {
    expect(RecurringExpenseHelper.detect(monthly(['2026-07', '2026-08', '2026-11', '2026-12'], 35_000, 'Monchis'), '2026-12')).toEqual([]);
  });

  it('tolera hasta 15 % de diferencia y avisa cuando el último pago subió', () => {
    const result = RecurringExpenseHelper.detect([
      mov('2026-09-18', 41_000, 'Netflix'), mov('2026-10-18', 42_000, 'Netflix'), mov('2026-11-18', 45_000, 'Netflix'),
    ], '2026-12');
    expect(result).toHaveLength(1);
    expect(result[0].averageAmount).toBe(42_667);
    expect(result[0].increase).toEqual({ percentage: 7, previousAmount: 42_000, previousMonth: '2026-10' });
  });

  it('montos muy distintos no cuentan', () => {
    expect(RecurringExpenseHelper.detect([
      mov('2026-09-10', 190_000), mov('2026-10-10', 300_000), mov('2026-11-10', 120_000), mov('2026-12-10', 210_000),
    ], '2026-12')).toEqual([]);
  });

  it('gastos sueltos y frecuentes (más de 2 por mes) no son recurrentes', () => {
    const food = ['2026-09', '2026-10', '2026-11', '2026-12'].flatMap(month =>
      ['02', '09', '16', '23'].map(day => mov(`${month}-${day}`, 10_000, '', 'food')));
    expect(RecurringExpenseHelper.detect(food, '2026-12')).toEqual([]);
  });

  it('un mes con un pago extra de la misma descripción sigue contando el pago habitual', () => {
    const result = RecurringExpenseHelper.detect([
      mov('2026-09-04', 60_000, 'Purina', 'pets'), mov('2026-10-01', 60_000, 'Purina', 'pets'),
      mov('2026-10-20', 1_000, 'Purina', 'pets'), mov('2026-11-02', 60_000, 'Purina', 'pets'),
    ], '2026-12');
    expect(result.map(r => [r.key, r.averageAmount, r.monthsSeen])).toEqual([['pets|purina', 60_000, ['2026-09', '2026-10', '2026-11']]]);
  });

  it('sin descripción agrupa por categoría y ordena de mayor a menor', () => {
    const result = RecurringExpenseHelper.detect([
      ...monthly(['2026-10', '2026-11', '2026-12'], 120_000, '', '09', 'phone'),
      ...monthly(['2026-10', '2026-11', '2026-12'], 300_000, '', '02', 'house'),
    ], '2026-12');
    expect(result.map(r => [r.key, r.usualDay])).toEqual([['house|', 2], ['phone|', 9]]);
  });

  it('lo anterior a los últimos 6 meses no se mira', () => {
    expect(RecurringExpenseHelper.detect(monthly(['2026-01', '2026-02', '2026-03'], 50_000, 'Viejo'), '2026-12')).toEqual([]);
  });
});
