import { BadRequestException } from '@nestjs/common';
import { RecurringExpenseManagerService } from './recurring-expense-manager.service';
import { ImportedMovementAccessModel, MyMoneyCategoryMappingAccessModel, MyMoneyLinkTarget } from '../../access/contract/mymoney';
import { RecurringExpenseDecisionAccessModel } from '../../access/contract/recurring-expenses';

const noTarget = new MyMoneyLinkTarget(null, null, null);
const mapping = (id: string, name: string, movementType: number, kind: number) =>
  new MyMoneyCategoryMappingAccessModel(1, 7, id, name, movementType, kind, false, false, noTarget, false);
let nextId = 1;
const movement = (categoryExternalId: string, date: string, amount: number, note = '', movementType = 1) =>
  new ImportedMovementAccessModel(nextId++, `m${nextId}`, categoryExternalId, date, movementType, amount, note);

const MAPPINGS = [
  mapping('ent', 'Entertainment', 1, 1),
  mapping('loan', 'Loan payments', 1, 2), // transferencia: no es un gasto recurrente
  mapping('salary', 'Salary', 2, 3),
];
const MONTHS = ['2026-09', '2026-10', '2026-11', '2026-12'];
const MOVEMENTS = [
  ...MONTHS.map(m => movement('ent', `${m}-18`, 45_000, 'Netflix')),
  ...MONTHS.map(m => movement('ent', `${m}-05`, 190_000, 'Internet')),
  ...MONTHS.map(m => movement('loan', `${m}-04`, 240_000, 'Cuota')),
  ...MONTHS.map(m => movement('salary', `${m}-01`, 2_350_000, '', 2)),
];

const setup = (decisions: RecurringExpenseDecisionAccessModel[] = [], movements = MOVEMENTS) => {
  const decisionAccess = { getAll: jest.fn().mockResolvedValue(decisions), upsert: jest.fn().mockResolvedValue(undefined) };
  const movementAccess = {
    getBetween: jest.fn().mockResolvedValue(movements),
    getLatestDate: jest.fn().mockResolvedValue(movements.map(m => m.date).sort().at(-1) ?? null),
  };
  const mappingAccess = { getAll: jest.fn().mockResolvedValue(MAPPINGS) };
  const ruleAccess = { getAll: jest.fn().mockResolvedValue([]) };
  const service = new RecurringExpenseManagerService(decisionAccess as any, movementAccess as any, mappingAccess as any, ruleAccess as any);
  return { service, decisionAccess };
};

describe('RecurringExpenseManagerService', () => {
  it('detecta solo consumo, suma por mes y calcula el % sobre el ingreso', async () => {
    const { service } = setup();
    const summary = await service.getSummary(7, '2026-12-30');
    expect(summary.items.map(i => [i.key, i.categoryName, i.note, i.status, i.averageAmount])).toEqual([
      ['ent|internet', 'Entertainment', 'Internet', 'pending', 190_000],
      ['ent|netflix', 'Entertainment', 'Netflix', 'pending', 45_000],
    ]);
    expect(summary).toMatchObject({ monthlyTotal: 235_000, confirmedTotal: 0, pendingCount: 2, monthlyIncome: 2_350_000, incomePercentage: 10 });
    expect(summary.months).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  });

  it('lo ignorado no vuelve a aparecer en la lista ni en el total; lo confirmado y renombrado se respeta', async () => {
    const { service } = setup([
      new RecurringExpenseDecisionAccessModel(1, 7, 'ent|internet', 2, null),
      new RecurringExpenseDecisionAccessModel(2, 7, 'ent|netflix', 1, 'Películas'),
    ]);
    const summary = await service.getSummary(7, '2026-12-30');
    expect(summary.items.map(i => [i.key, i.status, i.name])).toEqual([['ent|netflix', 'confirmed', 'Películas']]);
    expect(summary.ignored.map(i => i.key)).toEqual(['ent|internet']);
    expect(summary).toMatchObject({ monthlyTotal: 45_000, confirmedTotal: 45_000, pendingCount: 0 });
  });

  it('sin movimientos importados devuelve un resumen vacío', async () => {
    const { service } = setup([], []);
    expect(await service.getSummary(7, '2026-12-30')).toMatchObject({ lastImportedDate: null, items: [], monthlyIncome: null });
  });

  it('guarda la decisión con el nombre limpio y rechaza categorías que no son de consumo', async () => {
    const { service, decisionAccess } = setup();
    await service.saveDecision(7, 'ent|netflix', 'confirmed', '  Películas ');
    expect(decisionAccess.upsert).toHaveBeenCalledWith(7, 'ent|netflix', 1, 'Películas');
    await service.saveDecision(7, 'ent|netflix', 'pending', '   ');
    expect(decisionAccess.upsert).toHaveBeenLastCalledWith(7, 'ent|netflix', 0, null);
    await expect(service.saveDecision(7, 'loan|cuota', 'ignored', null)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.saveDecision(7, 'sin-separador', 'ignored', null)).rejects.toBeInstanceOf(BadRequestException);
  });
});
