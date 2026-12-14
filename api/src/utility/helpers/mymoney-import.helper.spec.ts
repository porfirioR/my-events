import { MyMoneyCategoryKind, MyMoneyMovementTypeEnum } from '../enums';
import { MyMoneyMovement } from './mymoney-export.helper';
import { ImportedMovementSnapshot, MyMoneyImportHelper } from './mymoney-import.helper';

const { Expense, Income } = MyMoneyMovementTypeEnum;

const movement = (id: string, date: string, amount = 1000, overrides: Partial<MyMoneyMovement> = {}): MyMoneyMovement => ({
  id,
  date,
  type: 'expense',
  categoryId: 'food',
  amount,
  memorandum: '',
  direction: null,
  ...overrides,
});

const stored = (id: number, externalId: string, date: string, amount = 1000, overrides: Partial<ImportedMovementSnapshot> = {}): ImportedMovementSnapshot => ({
  id,
  externalId,
  categoryExternalId: 'food',
  date,
  movementType: Expense,
  amount,
  note: '',
  ...overrides,
});

const range = { from: '2026-10-01', to: '2026-10-31' };

describe('MyMoneyImportHelper', () => {
  describe('plan', () => {
    it('creates everything on the first import', () => {
      const plan = MyMoneyImportHelper.plan([], { ...range, movements: [movement('a', '2026-10-01'), movement('b', '2026-10-31')] });
      expect(plan.toCreate.map(m => m.externalId)).toEqual(['a', 'b']);
      expect(plan.toUpdate).toEqual([]);
      expect(plan.toDelete).toEqual([]);
      expect(plan.unchanged).toBe(0);
    });

    it('gives the same result when the same file is imported twice', () => {
      const movements = [movement('a', '2026-10-05', 1000, { memorandum: 'Aho3 5/12' })];
      const plan = MyMoneyImportHelper.plan([stored(1, 'a', '2026-10-05', 1000, { note: 'Aho3 5/12' })], { ...range, movements });
      expect(plan).toEqual({ toCreate: [], toUpdate: [], toRematch: [], toDelete: [], unchanged: 1, skippedYields: 0 });
    });

    it('updates movements edited in MyMoney, even when they moved to another date', () => {
      const plan = MyMoneyImportHelper.plan(
        [stored(1, 'a', '2026-09-30'), stored(2, 'b', '2026-10-02')],
        { ...range, movements: [movement('a', '2026-10-01'), movement('b', '2026-10-02', 2000, { type: 'income', categoryId: 'salary' })] },
      );
      expect(plan.toUpdate).toEqual([
        { externalId: 'a', categoryExternalId: 'food', date: '2026-10-01', movementType: Expense, amount: 1000, note: '' },
        { externalId: 'b', categoryExternalId: 'salary', date: '2026-10-02', movementType: Income, amount: 2000, note: '' },
      ]);
      expect(plan.toDelete).toEqual([]);
    });

    it('deletes what was imported inside the range and is no longer in the file', () => {
      const plan = MyMoneyImportHelper.plan(
        [stored(1, 'kept', '2026-10-10'), stored(2, 'deleted', '2026-10-10'), stored(3, 'before', '2026-09-30'), stored(4, 'after', '2026-11-01')],
        { ...range, movements: [movement('kept', '2026-10-10')] },
      );
      expect(plan.toDelete).toEqual([2]);
      expect(plan.unchanged).toBe(1);
    });

    it('stores saving deposits as expenses, withdrawals as incomes and skips yields', () => {
      const plan = MyMoneyImportHelper.plan([], {
        ...range,
        movements: [
          movement('d', '2026-10-01', 100, { type: 'saving', categoryId: 'cda', direction: 'deposit' }),
          movement('w', '2026-10-02', 250, { type: 'saving', categoryId: 'cda', direction: 'withdrawal' }),
          movement('y', '2026-10-02', 50, { type: 'saving', categoryId: 'cda', direction: 'yield' }),
        ],
      });
      expect(plan.toCreate.map(m => [m.externalId, m.movementType])).toEqual([['d', Expense], ['w', Income]]);
      expect(plan.skippedYields).toBe(1);
    });

    it('keeps the row when a movement only moved to another category (v2 system categories)', () => {
      const plan = MyMoneyImportHelper.plan(
        [stored(1, 'a', '2026-10-05', 1000, { categoryExternalId: 'gas' })],
        { ...range, movements: [movement('a', '2026-10-05', 1000, { categoryId: 'system-expense-fuel' })] },
      );
      expect(plan.toUpdate.map(m => [m.externalId, m.categoryExternalId])).toEqual([['a', 'system-expense-fuel']]);
      expect(plan.toCreate).toEqual([]);
      expect(plan.toDelete).toEqual([]);
    });

    it('rematches a movement recreated in MyMoney with another id instead of deleting it', () => {
      const plan = MyMoneyImportHelper.plan(
        [stored(1, 'old', '2026-10-01', 500, { note: 'itau1 1/12' })],
        { ...range, movements: [movement('new', '2026-10-31', 500, { memorandum: 'Itau1  1/12' })] },
      );
      expect(plan.toRematch).toEqual([{
        id: 1,
        previousExternalId: 'old',
        values: { externalId: 'new', categoryExternalId: 'food', date: '2026-10-31', movementType: Expense, amount: 500, note: 'Itau1  1/12' },
      }]);
      expect(plan.toCreate).toEqual([]);
      expect(plan.toDelete).toEqual([]);
    });

    it('does not rematch when the pair is ambiguous, too far or different', () => {
      const ambiguous = MyMoneyImportHelper.plan(
        [stored(1, 'old', '2026-10-10', 500, { note: 'Ña 8' })],
        { ...range, movements: [movement('n1', '2026-10-11', 500, { memorandum: 'Ña 8' }), movement('n2', '2026-10-12', 500, { memorandum: 'Ña 8' })] },
      );
      expect(ambiguous.toRematch).toEqual([]);
      expect(ambiguous.toDelete).toEqual([1]);

      const twoOld = MyMoneyImportHelper.plan(
        [stored(1, 'o1', '2026-10-10', 500, { note: 'Ña 8' }), stored(2, 'o2', '2026-10-11', 500, { note: 'Ña 8' })],
        { ...range, movements: [movement('n1', '2026-10-12', 500, { memorandum: 'Ña 8' })] },
      );
      expect(twoOld.toRematch).toEqual([]);

      const other = MyMoneyImportHelper.plan(
        [stored(1, 'old', '2026-10-01', 500, { note: 'CDA' }), stored(2, 'old2', '2026-10-01', 500, { note: 'CDA' })],
        {
          from: '2026-09-01',
          to: '2026-12-31',
          movements: [movement('far', '2026-12-15', 500, { memorandum: 'CDA' }), movement('amount', '2026-10-02', 501, { memorandum: 'CDA' })],
        },
      );
      expect(other.toRematch).toEqual([]);
      expect(other.toDelete).toEqual([1, 2]);
    });

    it('cuts the note to the column length', () => {
      const plan = MyMoneyImportHelper.plan([], { ...range, movements: [movement('a', '2026-10-01', 1, { memorandum: 'x'.repeat(600) })] });
      expect(plan.toCreate[0].note.length).toBe(500);
    });
  });

  describe('classify', () => {
    it('adds each movement to the kind of its category and leaves pending ones unclassified', () => {
      const summary = MyMoneyImportHelper.classify(
        [
          movement('a', '2026-10-01', 100, { categoryId: 'food' }),
          movement('b', '2026-10-01', 200, { categoryId: 'saving' }),
          movement('c', '2026-10-01', 300, { type: 'income', categoryId: 'salary' }),
          movement('d', '2026-10-01', 400, { type: 'income', categoryId: 'refunds' }),
          movement('e', '2026-10-01', 500, { categoryId: 'new' }),
          movement('f', '2026-10-01', 600, { categoryId: 'unknown' }),
        ],
        [
          { categoryExternalId: 'food', kind: MyMoneyCategoryKind.Consumption, needsReview: false },
          { categoryExternalId: 'saving', kind: MyMoneyCategoryKind.Transfer, needsReview: false },
          { categoryExternalId: 'salary', kind: MyMoneyCategoryKind.Income, needsReview: false },
          { categoryExternalId: 'refunds', kind: MyMoneyCategoryKind.Refund, needsReview: false },
          { categoryExternalId: 'new', kind: MyMoneyCategoryKind.Consumption, needsReview: true },
        ],
      );
      expect(summary).toEqual({
        consumption: { count: 1, amount: 100 },
        transfer: { count: 1, amount: 200 },
        income: { count: 1, amount: 300 },
        refund: { count: 1, amount: 400 },
        unclassified: { count: 2, amount: 1100 },
        saving: { deposit: { count: 0, amount: 0 }, withdrawal: { count: 0, amount: 0 }, yield: { count: 0, amount: 0 } },
      });
    });

    it('counts saving deposits and withdrawals as transfers and yields only as savings', () => {
      const summary = MyMoneyImportHelper.classify(
        [
          movement('a', '2026-10-01', 100, { type: 'saving', categoryId: 'cda', direction: 'deposit' }),
          movement('b', '2026-10-02', 250, { type: 'saving', categoryId: 'cda', direction: 'withdrawal' }),
          movement('c', '2026-10-02', 50, { type: 'saving', categoryId: 'cda', direction: 'yield' }),
        ],
        [{ categoryExternalId: 'cda', kind: MyMoneyCategoryKind.Transfer, needsReview: false }],
      );
      expect(summary.transfer).toEqual({ count: 2, amount: 350 });
      expect(summary.saving).toEqual({ deposit: { count: 1, amount: 100 }, withdrawal: { count: 1, amount: 250 }, yield: { count: 1, amount: 50 } });
    });
  });
});
