import { BadRequestException } from '@nestjs/common';
import { BudgetManagerService } from './budget-manager.service';
import { CategoryBudgetAccessModel } from '../../access/contract/budgets';
import { ImportedMovementAccessModel, MyMoneyCategoryMappingAccessModel, MyMoneyLinkTarget } from '../../access/contract/mymoney';

const noTarget = new MyMoneyLinkTarget(null, null, null);
const mapping = (id: string, name: string, movementType: number, kind: number, isEssential = false) =>
  new MyMoneyCategoryMappingAccessModel(1, 7, id, name, movementType, kind, isEssential, false, noTarget, false);
let nextId = 1;
const movement = (categoryExternalId: string, date: string, amount: number, movementType = 1) =>
  new ImportedMovementAccessModel(nextId++, `m${nextId}`, categoryExternalId, date, movementType, amount, '');

const MAPPINGS = [
  mapping('super', 'Supermercado', 1, 1, true),
  mapping('food', 'Comida afuera', 1, 1),
  mapping('cda', 'CDA', 1, 2),         // transferencia: no lleva tope
  mapping('salary', 'Salario', 2, 3),
  mapping('refund', 'Reintegros', 2, 4),
];

const setup = (movements: ImportedMovementAccessModel[], budgets: CategoryBudgetAccessModel[] = []) => {
  const budgetAccess = { getAll: jest.fn().mockResolvedValue(budgets), upsert: jest.fn().mockResolvedValue(undefined) };
  const movementAccess = {
    getBetween: jest.fn().mockResolvedValue(movements),
    getLatestDate: jest.fn().mockResolvedValue(movements.map(m => m.date).sort().at(-1) ?? null),
  };
  const mappingAccess = { getAll: jest.fn().mockResolvedValue(MAPPINGS) };
  const ruleAccess = { getAll: jest.fn().mockResolvedValue([]) };
  const service = new BudgetManagerService(budgetAccess as any, movementAccess as any, mappingAccess as any, ruleAccess as any);
  return { service, budgetAccess };
};

describe('BudgetManagerService', () => {
  it('arma el mes en curso con el tope que gana, el avance del mes, reintegros y sugerencia', async () => {
    const { service } = setup([
      movement('super', '2026-11-10', 700_000),
      movement('super', '2026-11-29', 100_000),
      movement('super', '2026-12-05', 600_000),
      movement('food', '2026-12-06', 450_000),
      movement('cda', '2026-12-07', 1_000_000),
      movement('refund', '2026-12-08', 50_000, 2),
    ], [
      new CategoryBudgetAccessModel(1, 7, 'super', 2, '2026-10-01', 700_000),
      new CategoryBudgetAccessModel(2, 7, 'super', 1, '2026-12-01', 1_000_000),
      new CategoryBudgetAccessModel(3, 7, 'food', 2, '2026-10-01', 400_000),
    ]);

    const summary = await service.getSummary(7, '2026-12-15');

    expect(summary).toMatchObject({
      month: '2026-12',
      state: 'inProgress',
      lastImportedDate: '2026-12-08',
      monthProgress: 48.4,
      totalBudget: 1_400_000,
      budgetedSpent: 1_050_000,
      totalSpent: 1_050_000,
      refunds: 50_000,
      overBudgetCount: 1,
    });
    expect(summary.categories.map(c => c.categoryExternalId)).toEqual(['food', 'super']);
    expect(summary.categories[0]).toMatchObject({ origin: 'myMoney', amount: 400_000, status: 'bad', percentage: 112.5 });
    expect(summary.categories[1]).toMatchObject({ origin: 'myEvents', amount: 1_000_000, myMoneyAmount: 700_000, status: 'good', suggestion: 800_000 });
  });

  it('distingue un mes terminado completo, uno al que le faltan días y uno sin datos', async () => {
    const complete = await setup([movement('super', '2026-11-28', 1)]).service.getSummary(7, '2026-12-15', '2026-11');
    const partial = await setup([movement('super', '2026-11-10', 1)]).service.getSummary(7, '2026-12-15', '2026-11');
    const empty = await setup([]).service.getSummary(7, '2026-12-15', '2026-11');
    expect([complete.state, partial.state, empty.state]).toEqual(['complete', 'partial', 'empty']);
    expect(complete.monthProgress).toBe(100);
  });

  it('guarda el tope propio desde el mes elegido; null vuelve a usar el de MyMoney', async () => {
    const { service, budgetAccess } = setup([]);
    await service.setBudget(7, 'super', 900_000, '2027-01');
    await service.setBudget(7, 'food', null, '2027-01');
    expect(budgetAccess.upsert).toHaveBeenNthCalledWith(1, 7, [{ categoryExternalId: 'super', source: 1, validFrom: '2027-01-01', amount: 900_000 }]);
    expect(budgetAccess.upsert).toHaveBeenNthCalledWith(2, 7, [{ categoryExternalId: 'food', source: 1, validFrom: '2027-01-01', amount: null }]);
  });

  it('rechaza topes en categorías que no son de consumo, montos inválidos y meses mal formados', async () => {
    const { service, budgetAccess } = setup([]);
    await expect(service.setBudget(7, 'cda', 100, '2027-01')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.setBudget(7, 'unknown', 100, '2027-01')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.setBudget(7, 'super', -1, '2027-01')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.setBudget(7, 'super', 100, '2027-13')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.getSummary(7, '2026-12-15', '2026-1')).rejects.toBeInstanceOf(BadRequestException);
    expect(budgetAccess.upsert).not.toHaveBeenCalled();
  });
});
