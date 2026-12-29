import { DashboardManagerService } from './dashboard-manager.service';
import { SavingsGoalAccessModel, SavingsInstallmentAccessModel } from '../../access/contract/savings';
import { AccountAccessModel, AccountBalanceSnapshotAccessModel } from '../../access/contract/accounts';
import { ImportedMovementAccessModel, MyMoneyCategoryMappingAccessModel, MyMoneyLinkTarget } from '../../access/contract/mymoney';
import { MyMoneyCategoryKind, MyMoneyMovementTypeEnum, ProgressionType } from '../../utility/enums';

// Consultas del dashboard que usa el conector de Claude (#300)

const TODAY = '2026-12-25';
const date = (value: string) => new Date(`${value}T00:00:00Z`);

const goal = (values: Partial<SavingsGoalAccessModel>): SavingsGoalAccessModel => ({
  userId: 10, currencyId: 4, description: null, numberOfInstallments: null, baseAmount: null, incrementAmount: null,
  expectedEndDate: null, completedDate: null, dateCreated: date('2026-01-01'), dateUpdated: date('2026-01-01'), frequencyId: null,
  annualRatePercentage: null, paymentPeriod: null, institutionId: null, payoutDate: null, payoutAmount: null, plannedDestination: null,
  paidInstallmentsCount: 0, payoutAccountId: null, startDate: date('2026-01-01'), statusId: 1,
  ...values,
} as SavingsGoalAccessModel);

const installment = (goalId: number, number: number, statusId: number, dueDate: string | null, amount = 100_000) =>
  new SavingsInstallmentAccessModel(goalId * 100 + number, goalId, number, amount, statusId, dueDate ? date(dueDate) : null, null, date('2026-01-01'));

const mapping = (id: string, name: string, kind: MyMoneyCategoryKind, movementType: number, isEssential = false) =>
  new MyMoneyCategoryMappingAccessModel(1, 10, id, name, movementType, kind, isEssential, false, new MyMoneyLinkTarget(null, null, null), false);

const movement = (day: string, movementType: number, amount: number, categoryExternalId: string) =>
  new ImportedMovementAccessModel(1, `${day}-${categoryExternalId}-${amount}`, categoryExternalId, day, movementType, amount, '');

describe('DashboardManagerService (conector de Claude, #300)', () => {
  const access = {
    accounts: { getAll: jest.fn() },
    snapshots: { getByAccountIds: jest.fn() },
    goals: { getAll: jest.fn() },
    installments: { getByGoalIds: jest.fn() },
    imported: { getLatestDate: jest.fn(), getBetween: jest.fn() },
    mappings: { getAll: jest.fn() },
    rules: { getAll: jest.fn().mockResolvedValue([]) },
    institutions: { getAll: jest.fn().mockResolvedValue([{ id: 7, name: 'Banco Uno' }, { id: 8, name: 'Itaú' }]) },
  };
  const service = new DashboardManagerService(
    {} as never,
    access.accounts as never,
    access.snapshots as never,
    access.goals as never,
    access.installments as never,
    {} as never,
    {} as never,
    access.imported as never,
    access.mappings as never,
    access.rules as never,
    {} as never,
    {} as never,
    access.institutions as never,
    { getAll: jest.fn().mockResolvedValue([]) } as never,
  );

  beforeEach(() => jest.clearAllMocks());

  describe('getSavingsOverview', () => {
    beforeEach(() => {
      access.goals.getAll.mockResolvedValue([
        goal({ id: 1, name: 'Ña 12', progressionTypeId: ProgressionType.Scheduled, institutionId: 8, currentAmount: '300000' as never, targetAmount: 1_300_000,
          baseAmount: 100_000, numberOfInstallments: 12, annualRatePercentage: 8, expectedEndDate: date('2027-11-01') }),
        goal({ id: 2, name: 'CDA cobrado', progressionTypeId: ProgressionType.CDA, statusId: 5, institutionId: 7, currentAmount: 0, targetAmount: 10_900_000,
          baseAmount: 10_000_000, annualRatePercentage: 9, payoutDate: date('2026-11-20'), payoutAmount: 10_850_000, payoutAccountId: 31 }),
        goal({ id: 3, name: 'Cancelado', progressionTypeId: ProgressionType.Fixed, statusId: 4, currentAmount: 50_000, targetAmount: 500_000 }),
      ]);
      access.installments.getByGoalIds.mockResolvedValue([
        installment(1, 1, 2, '2026-10-01'),
        installment(1, 2, 2, '2026-11-01'),
        installment(1, 3, 1, '2026-12-01'),
        installment(1, 4, 1, '2027-01-01'),
        installment(1, 5, 3, '2027-02-01'),
        installment(1, 6, 1, '2026-12-20'),
      ]);
      access.accounts.getAll.mockResolvedValue([new AccountAccessModel(31, 10, 7, 4, 'Caja de ahorro', 2, true, null)]);
    });

    it('trae las cuotas de todas las metas en una sola consulta', async () => {
      await service.getSavingsOverview(10, TODAY);

      expect(access.installments.getByGoalIds).toHaveBeenCalledTimes(1);
      expect(access.installments.getByGoalIds).toHaveBeenCalledWith([1, 2, 3]);
    });

    it('calcula avance, próxima cuota y atrasadas sin contar las salteadas', async () => {
      const { goals } = await service.getSavingsOverview(10, TODAY);
      const scheduled = goals[0];

      expect(scheduled).toMatchObject({ name: 'Ña 12', institutionName: 'Itaú', currentAmount: 300_000, progressPercentage: 23.1, expectedEndDate: '2027-11-01' });
      expect(scheduled.paidInstallments).toBe(2);
      expect(scheduled.totalInstallments).toBe(5);
      expect(scheduled.nextInstallment).toEqual({ dueDate: '2026-12-01', amount: 100_000 });
      expect(scheduled.overdueCount).toBe(2);
      expect(scheduled.overdueAmount).toBe(200_000);
      // Programado: meta − cuota × cuotas
      expect(scheduled.estimatedYield).toBe(100_000);
    });

    it('un CDA cobrado muestra el rendimiento real y la cuenta donde se acreditó', async () => {
      const cda = (await service.getSavingsOverview(10, TODAY)).goals[1];

      expect(cda).toMatchObject({ estimatedYield: 900_000, payoutDate: '2026-11-20', payoutAmount: 10_850_000, actualYield: 850_000, payoutAccountName: 'Caja de ahorro' });
    });

    it('un ahorro cobrado antes de tiempo mide la ganancia contra lo aportado, no contra la meta (#305)', async () => {
      access.goals.getAll.mockResolvedValue([
        goal({ id: 4, name: 'Aho 3', progressionTypeId: ProgressionType.Scheduled, statusId: 5, currentAmount: '2100000' as never, targetAmount: 4_300_000,
          baseAmount: 350_000, numberOfInstallments: 12, annualRatePercentage: 8, payoutDate: date('2026-11-11'), payoutAmount: 2_119_641 }),
        goal({ id: 5, name: 'Rueda', progressionTypeId: ProgressionType.Rotating, statusId: 5, currentAmount: 2_756_000, targetAmount: 2_756_000,
          baseAmount: 106_000, numberOfInstallments: 26, payoutDate: date('2026-12-23'), payoutAmount: 2_756_000 }),
      ]);
      access.installments.getByGoalIds.mockResolvedValue([]);

      const [early, rotating] = (await service.getSavingsOverview(10, TODAY)).goals;

      expect(early.actualYield).toBe(19_641);
      // Sin tasa no hay interés esperado, pero el cobro igual se compara con lo aportado
      expect(rotating).toMatchObject({ estimatedYield: null, actualYield: 0 });
    });

    it('los totales solo suman las metas que todavía tienen plata', async () => {
      const { totals } = await service.getSavingsOverview(10, TODAY);

      expect(totals).toEqual([{ currencyId: 4, saved: 300_000, target: 1_300_000 }]);
    });
  });

  describe('getAccountsOverview', () => {
    it('devuelve el último saldo de cada cuenta activa y los meses sin actualizar', async () => {
      access.accounts.getAll.mockResolvedValue([
        new AccountAccessModel(31, 10, 7, 4, 'Caja de ahorro', 2, true, null),
        new AccountAccessModel(32, 10, 8, 4, 'Efectivo', 3, true, null),
        new AccountAccessModel(33, 10, 7, 2, 'Cuenta USD', 1, true, null),
        new AccountAccessModel(34, 10, 7, 4, 'Cerrada', 1, false, null),
      ]);
      access.snapshots.getByAccountIds.mockResolvedValue([
        new AccountBalanceSnapshotAccessModel(1, 31, '2026-11-01', 1_000_000),
        new AccountBalanceSnapshotAccessModel(2, 31, '2026-12-01', '2000000' as never),
        new AccountBalanceSnapshotAccessModel(3, 32, '2026-09-01', 300_000),
      ]);

      const model = await service.getAccountsOverview(10, TODAY);

      expect(access.snapshots.getByAccountIds).toHaveBeenCalledWith([31, 32, 33], null, null);
      expect(model.accounts.map(a => [a.name, a.institutionName, a.balance, a.balanceMonth, a.monthsSinceUpdate])).toEqual([
        ['Caja de ahorro', 'Banco Uno', 2_000_000, '2026-12', 0],
        ['Efectivo', 'Itaú', 300_000, '2026-09', 3],
        ['Cuenta USD', 'Banco Uno', null, null, null],
      ]);
      expect(model.totals).toEqual([{ currencyId: 4, balance: 2_300_000 }]);
    });
  });

  describe('getMonthlyCashflow', () => {
    const EXPENSE = MyMoneyMovementTypeEnum.Expense;
    const INCOME = MyMoneyMovementTypeEnum.Income;

    beforeEach(() => {
      access.mappings.getAll.mockResolvedValue([
        mapping('salary', 'Sueldo', MyMoneyCategoryKind.Income, INCOME),
        mapping('market', 'Supermercado', MyMoneyCategoryKind.Consumption, EXPENSE, true),
        mapping('outings', 'Salidas', MyMoneyCategoryKind.Consumption, EXPENSE),
        mapping('loans', 'Préstamos', MyMoneyCategoryKind.Transfer, EXPENSE),
      ]);
      access.imported.getBetween.mockResolvedValue([
        movement('2026-10-05', INCOME, 8_000_000, 'salary'),
        movement('2026-10-10', EXPENSE, 3_000_000, 'market'),
        movement('2026-11-05', INCOME, 8_000_000, 'salary'),
        movement('2026-11-10', EXPENSE, 1_500_000, 'market'),
        movement('2026-11-15', EXPENSE, 600_000, 'outings'),
        movement('2026-11-28', EXPENSE, 900_000, 'loans'),
      ]);
    });

    it('sin month usa el último mes terminado con movimientos importados', async () => {
      access.imported.getLatestDate.mockResolvedValue('2026-11-28');

      const model = await service.getMonthlyCashflow(10, TODAY);

      expect(access.imported.getLatestDate).toHaveBeenCalledWith(10, TODAY);
      expect(model.month).toBe('2026-11');
      expect(model.isComplete).toBe(true);
      expect(model.lastImportedDate).toBe('2026-11-28');
    });

    it('si lo último importado es del mes en curso, toma el mes anterior', async () => {
      access.imported.getLatestDate.mockResolvedValue('2026-12-03');

      expect((await service.getMonthlyCashflow(10, TODAY)).month).toBe('2026-11');
    });

    it('calcula totales, categorías y comparaciones con la clasificación de MyMoney', async () => {
      access.imported.getLatestDate.mockResolvedValue('2026-11-28');

      const model = await service.getMonthlyCashflow(10, TODAY, '2026-11');

      expect(model.totals).toMatchObject({ income: 8_000_000, consumption: 2_100_000, netConsumption: 2_100_000, essentialExpense: 1_500_000 });
      expect(model.nonEssentialExpense).toBe(600_000);
      // Las cuotas de préstamos son transferencias: no son gasto
      expect(model.otherTransfersOut).toBe(900_000);
      expect(model.topCategories.map(c => [c.name, c.amount, c.isEssential, c.sharePercentage])).toEqual([
        ['Supermercado', 1_500_000, true, 71.4],
        ['Salidas', 600_000, false, 28.6],
      ]);
      expect(model.previousMonth).toBe('2026-10');
      expect(model.previous).toMatchObject({ income: 8_000_000, consumption: 3_000_000 });
      // El promedio solo usa los meses previos con datos
      expect(model.averageMonths).toEqual(['2026-10']);
      expect(model.average).toMatchObject({ consumption: 3_000_000 });
    });

    it('un mes sin import completo o sin datos lo avisa', async () => {
      access.imported.getLatestDate.mockResolvedValue('2026-11-28');

      const current = await service.getMonthlyCashflow(10, TODAY, '2026-12');
      expect(current.isComplete).toBe(false);
      expect(current.movementCount).toBe(0);
      expect(current.previous).not.toBeNull();
    });
  });
});
