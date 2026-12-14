import { MyMoneyCategoryKind, MyMoneyMovementTypeEnum } from '../enums';
import { MyMoneyCategoryMappingHelper } from './mymoney-category-mapping.helper';
import { MyMoneyCategory } from './mymoney-export.helper';

const { Expense, Income, Saving } = MyMoneyMovementTypeEnum;
const { Consumption, Transfer, Refund } = MyMoneyCategoryKind;

const category = (id: string, name: string, type: 'income' | 'expense' | 'saving'): MyMoneyCategory => ({ id, name, type, active: true, earnsInterest: false });

describe('MyMoneyCategoryMappingHelper', () => {
  describe('defaultClassification', () => {
    it('classifies loan payments as transfers and leaves the rest as consumption', () => {
      ['Loans', 'Loan payments'].forEach(name =>
        expect(MyMoneyCategoryMappingHelper.defaultClassification(name, Expense).kind).toBe(Transfer));
      // Los ahorros ya no vienen como gastos: un gasto "Saving" es consumo
      expect(MyMoneyCategoryMappingHelper.defaultClassification('Saving', Expense).kind).toBe(Consumption);
      expect(MyMoneyCategoryMappingHelper.defaultClassification('CDA', Saving).kind).toBe(Transfer);
      expect(MyMoneyCategoryMappingHelper.defaultClassification('Clothing', Expense))
        .toEqual({ kind: Consumption, isEssential: false, isExtraordinary: false });
    });

    it('marks the default essential expenses', () => {
      ['Health', 'Car', 'Gas', 'House', 'Food', 'Super', 'Dentist', 'Tax', 'Pets', 'Telephone', 'Supermarket', 'Fuel', 'Pharmacy', 'Rent'].forEach(name =>
        expect(MyMoneyCategoryMappingHelper.defaultClassification(name, Expense))
          .toEqual({ kind: Consumption, isEssential: true, isExtraordinary: false }));
    });

    it('classifies income categories', () => {
      expect(MyMoneyCategoryMappingHelper.defaultClassification('Loans', Income).kind).toBe(Transfer);
      expect(MyMoneyCategoryMappingHelper.defaultClassification('Refunds', Income).kind).toBe(Refund);
      ['Awards', 'Bonus', 'Christmas bonus', 'Gifts received'].forEach(name =>
        expect(MyMoneyCategoryMappingHelper.defaultClassification(name, Income))
          .toEqual({ kind: MyMoneyCategoryKind.Income, isEssential: false, isExtraordinary: true }));
      // Extra work son trabajos extra reales: ingreso normal, igual que el salario
      expect(MyMoneyCategoryMappingHelper.defaultClassification('Extra work', Income))
        .toEqual({ kind: MyMoneyCategoryKind.Income, isEssential: false, isExtraordinary: false });
    });

    it('ignores case and surrounding spaces', () => {
      expect(MyMoneyCategoryMappingHelper.defaultClassification('  loan PAYMENTS ', Expense).kind).toBe(Transfer);
    });
  });

  describe('normalize', () => {
    it('keeps essential only for consumption and extraordinary only for income', () => {
      expect(MyMoneyCategoryMappingHelper.normalize(Transfer, true, true))
        .toEqual({ kind: Transfer, isEssential: false, isExtraordinary: false });
      expect(MyMoneyCategoryMappingHelper.normalize(Consumption, true, true))
        .toEqual({ kind: Consumption, isEssential: true, isExtraordinary: false });
      expect(MyMoneyCategoryMappingHelper.normalize(MyMoneyCategoryKind.Income, true, true))
        .toEqual({ kind: MyMoneyCategoryKind.Income, isEssential: false, isExtraordinary: true });
    });
  });

  describe('isKindAllowed', () => {
    it('allows only consumption or transfer for expenses', () => {
      expect(MyMoneyCategoryMappingHelper.isKindAllowed(Expense, Refund)).toBe(false);
      expect(MyMoneyCategoryMappingHelper.isKindAllowed(Expense, MyMoneyCategoryKind.Income)).toBe(false);
      expect(MyMoneyCategoryMappingHelper.isKindAllowed(Expense, Transfer)).toBe(true);
    });

    it('allows only transfer for savings', () => {
      expect(MyMoneyCategoryMappingHelper.allowedKinds(Saving)).toEqual([Transfer]);
      expect(MyMoneyCategoryMappingHelper.isKindAllowed(Saving, Consumption)).toBe(false);
    });

    it('allows income, transfer or refund for incomes', () => {
      expect(MyMoneyCategoryMappingHelper.isKindAllowed(Income, Consumption)).toBe(false);
      expect(MyMoneyCategoryMappingHelper.isKindAllowed(Income, Refund)).toBe(true);
    });
  });

  describe('planSync', () => {
    const categories = [
      category('loans-out', 'Loans', 'expense'),
      category('loans-in', 'Loans', 'income'),
      category('subs', 'Subscripción ', 'expense'),
    ];

    it('creates every category on the first sync without marking them for review', () => {
      const plan = MyMoneyCategoryMappingHelper.planSync([], categories);
      expect(plan.toRename).toEqual([]);
      expect(plan.toCreate).toHaveLength(3);
      expect(plan.toCreate.every(mapping => !mapping.needsReview)).toBe(true);
      // Loans gasto y Loans ingreso son categorías distintas en MyMoney
      expect(plan.toCreate.map(mapping => [mapping.categoryExternalId, mapping.movementType])).toEqual([
        ['loans-out', Expense],
        ['loans-in', Income],
        ['subs', Expense],
      ]);
      expect(plan.toCreate[2].categoryName).toBe('Subscripción');
    });

    it('marks categories that appear after the first sync for review', () => {
      const plan = MyMoneyCategoryMappingHelper.planSync(
        [{ id: 1, categoryExternalId: 'loans-out', categoryName: 'Loans' }],
        categories,
      );
      expect(plan.toCreate.map(mapping => mapping.categoryExternalId)).toEqual(['loans-in', 'subs']);
      expect(plan.toCreate.every(mapping => mapping.needsReview)).toBe(true);
    });

    it('renames a category without touching its classification', () => {
      const plan = MyMoneyCategoryMappingHelper.planSync(
        [
          { id: 1, categoryExternalId: 'loans-out', categoryName: 'Préstamos' },
          { id: 2, categoryExternalId: 'loans-in', categoryName: 'Loans' },
          { id: 3, categoryExternalId: 'subs', categoryName: 'Subscripción' },
          { id: 4, categoryExternalId: 'gone', categoryName: 'Borrada' },
        ],
        categories,
      );
      expect(plan.toCreate).toEqual([]);
      expect(plan.toRename).toEqual([{ id: 1, categoryName: 'Loans' }]);
    });
  });

  describe('previousCategories', () => {
    it('collects the categories where the movements were stored before', () => {
      const previous = MyMoneyCategoryMappingHelper.previousCategories(
        [
          { id: 'a', categoryId: 'fuel' },
          { id: 'b', categoryId: 'fuel' },
          { id: 'c', categoryId: 'home' },
          { id: 'd', categoryId: 'home' },
          { id: 'e', categoryId: 'food' },
          { id: 'new', categoryId: 'fuel' },
        ],
        [
          { externalId: 'a', categoryExternalId: 'gas' },
          { externalId: 'b', categoryExternalId: 'gas' },
          { externalId: 'c', categoryExternalId: 'ahorro-casa' },
          { externalId: 'd', categoryExternalId: 'ahorros' },
          { externalId: 'e', categoryExternalId: 'food' },
        ],
      );
      expect([...previous.entries()].map(([id, counts]) => [id, [...counts.entries()]])).toEqual([
        ['fuel', [['gas', 2]]],
        ['home', [['ahorro-casa', 1], ['ahorros', 1]]],
      ]);
    });
  });

  describe('planSync with inheritance (v2)', () => {
    const noTarget = { accountId: null, savingsGoalId: null, loanId: null };
    const existing = [
      { id: 1, categoryExternalId: 'gas', categoryName: 'Gas', movementType: Expense, kind: Consumption, isEssential: true, isExtraordinary: false, target: noTarget, needsReview: false },
      { id: 2, categoryExternalId: 'loans', categoryName: 'Loans', movementType: Expense, kind: Transfer, isEssential: false, isExtraordinary: false, target: { ...noTarget, loanId: 7 }, needsReview: false },
      { id: 3, categoryExternalId: 'ahorro-casa', categoryName: 'Ahorro Casa', movementType: Expense, kind: Transfer, isEssential: false, isExtraordinary: false, target: { ...noTarget, savingsGoalId: 76 }, needsReview: false },
      { id: 4, categoryExternalId: 'ahorros', categoryName: 'Ahorros', movementType: Income, kind: Transfer, isEssential: false, isExtraordinary: false, target: noTarget, needsReview: false },
      { id: 5, categoryExternalId: 'investments', categoryName: 'Investments', movementType: Expense, kind: Transfer, isEssential: false, isExtraordinary: false, target: { ...noTarget, savingsGoalId: 68 }, needsReview: false },
      { id: 6, categoryExternalId: 'pending', categoryName: 'Pending', movementType: Expense, kind: Consumption, isEssential: false, isExtraordinary: false, target: noTarget, needsReview: true },
    ];
    const plan = MyMoneyCategoryMappingHelper.planSync(
      existing,
      [
        category('fuel', 'Fuel', 'expense'),
        category('loan-payments', 'Loan payments', 'expense'),
        category('home', 'Home savings', 'saving'),
        category('stocks', 'Stocks and bonds', 'saving'),
        category('mixed', 'Mixed', 'expense'),
        category('from-pending', 'From pending', 'expense'),
        category('cda', 'CDA', 'saving'),
        category('brand-new', 'Brand new', 'expense'),
      ],
      new Map([
        ['fuel', new Map([['gas', 74]])],
        // 80 de Loans y 1 mal cargado en Ahorro Casa: hereda de Loans
        ['loan-payments', new Map([['loans', 80], ['ahorro-casa', 1]])],
        ['home', new Map([['ahorro-casa', 5], ['ahorros', 1]])],
        ['stocks', new Map([['investments', 3], ['ahorro-casa', 1]])],
        ['mixed', new Map([['gas', 5], ['loans', 5]])],
        ['from-pending', new Map([['pending', 2]])],
      ]),
    );
    const byId = (id: string) => plan.toCreate.find(mapping => mapping.categoryExternalId === id)!;

    it('copies the classification and target of a single reviewed category of the same type', () => {
      expect(byId('fuel')).toEqual({
        categoryExternalId: 'fuel', categoryName: 'Fuel', movementType: Expense, kind: Consumption,
        isEssential: true, isExtraordinary: false, needsReview: false, target: noTarget, inheritedFrom: ['Gas'],
      });
      expect(byId('loan-payments')).toMatchObject({ kind: Transfer, target: { ...noTarget, loanId: 7 }, needsReview: false, inheritedFrom: ['Loans'] });
    });

    it('a savings category inherits the goal only when every source with a goal agrees', () => {
      expect(byId('home')).toMatchObject({ movementType: Saving, kind: Transfer, needsReview: false, target: { ...noTarget, savingsGoalId: 76 }, inheritedFrom: ['Ahorro Casa', 'Ahorros'] });
      expect(byId('stocks')).toMatchObject({ kind: Transfer, target: noTarget, needsReview: false });
    });

    it('does not guess without a dominant source or with an unreviewed source', () => {
      expect(byId('mixed')).toMatchObject({ kind: Consumption, needsReview: true, inheritedFrom: [] });
      expect(byId('from-pending')).toMatchObject({ needsReview: true, inheritedFrom: [] });
    });

    it('a new savings category without history is a transfer that needs no review', () => {
      expect(byId('cda')).toMatchObject({ movementType: Saving, kind: Transfer, needsReview: false, target: noTarget, inheritedFrom: [] });
      expect(byId('brand-new')).toMatchObject({ kind: Consumption, needsReview: true });
    });
  });

  describe('matchesDescription', () => {
    it('matches the pattern at the start as a whole word, ignoring case and extra spaces', () => {
      expect(MyMoneyCategoryMappingHelper.matchesDescription('Ña 12', 'Ña 12 13/15')).toBe(true);
      expect(MyMoneyCategoryMappingHelper.matchesDescription('Ña 12', 'Ña 12/12')).toBe(true);
      expect(MyMoneyCategoryMappingHelper.matchesDescription('Aho3', 'aho3 6/12')).toBe(true);
      expect(MyMoneyCategoryMappingHelper.matchesDescription('Rueda', 'Rueda cu 37/60')).toBe(true);
      expect(MyMoneyCategoryMappingHelper.matchesDescription('ña  9', 'Ña 9')).toBe(true);
    });

    it('does not match a longer word or a pattern in the middle', () => {
      expect(MyMoneyCategoryMappingHelper.matchesDescription('Ña 1', 'Ña 12 13/15')).toBe(false);
      expect(MyMoneyCategoryMappingHelper.matchesDescription('Aho', 'Ahorro 15')).toBe(false);
      expect(MyMoneyCategoryMappingHelper.matchesDescription('Rueda', 'Cambio de rueda')).toBe(false);
      expect(MyMoneyCategoryMappingHelper.matchesDescription('', 'Rueda')).toBe(false);
    });
  });

  describe('findDescriptionRule', () => {
    const rules = [
      { pattern: 'Mbarete Porã', loanId: 23 },
      { pattern: 'Mbarete Porã ju', loanId: 24 },
      { pattern: 'Mbarete 3', loanId: 20 },
    ];

    it('picks the longest matching pattern, whatever the order of the rules', () => {
      expect(MyMoneyCategoryMappingHelper.findDescriptionRule(rules, 'Mbarete Porã ju 3/15')?.loanId).toBe(24);
      expect(MyMoneyCategoryMappingHelper.findDescriptionRule([...rules].reverse(), 'Mbarete Porã ju 3/15')?.loanId).toBe(24);
      expect(MyMoneyCategoryMappingHelper.findDescriptionRule(rules, 'Mbarete Porã 7/15')?.loanId).toBe(23);
      expect(MyMoneyCategoryMappingHelper.findDescriptionRule(rules, 'Mbarete 3 ju 4/15')?.loanId).toBe(20);
    });

    it('returns null when no pattern matches', () => {
      expect(MyMoneyCategoryMappingHelper.findDescriptionRule(rules, 'Ueno 6M 1/12')).toBeNull();
      expect(MyMoneyCategoryMappingHelper.findDescriptionRule([], 'Mbarete Porã')).toBeNull();
    });
  });
});
