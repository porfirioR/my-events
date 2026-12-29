import { DashboardManagerService } from './dashboard-manager.service';
import { CashFlowEventType, LoanDirection, MaturityEventType, ProgressionType } from '../../utility/enums';
import { HealthThresholdsModel } from '../models/dashboard/financial-health.model';

// Proyección de lo disponible (#307): qué cuotas y vencimientos entran y de dónde salen ingreso y gasto
describe('DashboardManagerService.getCashFlowForecast', () => {
  const TODAY = '2027-01-20';
  const goals = [
    { id: 1, name: 'Programado', currencyId: 4, statusId: 1, progressionTypeId: ProgressionType.Scheduled },
    { id: 2, name: 'Meta libre', currencyId: 4, statusId: 1, progressionTypeId: ProgressionType.FreeForm },
    { id: 3, name: 'CDA', currencyId: 4, statusId: 1, progressionTypeId: ProgressionType.CDA },
    { id: 4, name: 'Cobrado', currencyId: 4, statusId: 5, progressionTypeId: ProgressionType.Scheduled },
  ];
  const loans = [
    { id: 10, name: 'Préstamo', currencyId: 4, direction: LoanDirection.Borrowed, statusId: 1 },
    { id: 11, name: 'En dólares', currencyId: 1, direction: LoanDirection.Borrowed, statusId: 1 },
    { id: 12, name: 'Prestado', currencyId: 4, direction: LoanDirection.Lent, statusId: 1 },
  ];
  const access = {
    goals: { getAll: jest.fn().mockResolvedValue(goals) },
    savingsInstallments: { getDueBetweenByGoalIds: jest.fn().mockResolvedValue([{ savingsGoalId: 1, dueDate: new Date('2027-02-10'), amount: 100 }]) },
    loans: { getAll: jest.fn().mockResolvedValue(loans) },
    loanInstallments: {
      getDueBetweenByLoanIds: jest.fn().mockResolvedValue([{ loanId: 10, dueDate: new Date('2027-01-25'), totalAmount: 300 }]),
      getPendingByLoanIds: jest.fn().mockResolvedValue([
        { loanId: 10, dueDate: new Date('2026-11-05'), totalAmount: 300 },
        { loanId: 10, dueDate: new Date('2027-01-25'), totalAmount: 300 },
      ]),
    },
  };
  const service = new DashboardManagerService(
    {} as never, {} as never, {} as never,
    access.goals as never, access.savingsInstallments as never,
    {} as never, {} as never, {} as never, {} as never, {} as never,
    access.loans as never, access.loanInstallments as never,
    {} as never, {} as never,
  );

  const health = (overrides: object = {}) => ({
    liquidImmediate: 5000,
    monthlyNetIncome: 1000,
    monthlyEssentialExpense: 400,
    monthlyNetConsumption: 700,
    source: 'imported',
    thresholds: new HealthThresholdsModel(6, 3, 20, 10, 30, 40),
    ...overrides,
  });

  const event = (type: MaturityEventType, sourceId: number, date: string, amount: number, name: string) =>
    ({ type, sourceId, date, amount, name, currencyId: 4 });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(service, 'getNetWorth').mockResolvedValue({ lastSnapshotDate: '2027-01-01' } as never);
    jest.spyOn(service, 'getFinancialHealth').mockResolvedValue(health() as never);
    jest.spyOn(service, 'getMaturityCalendar').mockResolvedValue({
      months: [{
        month: '2027-03',
        events: [
          event(MaturityEventType.SavingsMaturity, 3, '2027-03-15', 2000, 'CDA'),
          event(MaturityEventType.SavingsMaturity, 2, '2027-03-20', 900, 'Meta libre'),
          event(MaturityEventType.LentCollection, 12, '2027-03-05', 50, 'Prestado'),
          event(MaturityEventType.LoanEnd, 10, '2027-03-30', 300, 'Préstamo'),
        ],
      }],
      overdue: [],
    } as never);
  });

  it('starts from the immediate balance at this month balance date and uses the MyMoney averages', async () => {
    const result = await service.getCashFlowForecast(1, TODAY, 3);
    expect(result).toMatchObject({ source: 'imported', startDate: '2027-01-01', staleBalances: false, openingBalance: 5000, monthlyIncome: 1000, monthlySpending: 700 });
    expect(result.months.map(m => m.month)).toEqual(['2027-01', '2027-02', '2027-03']);
    // Solo préstamos en guaraníes que debo, y cuotas de ahorros bloqueados que siguen en curso
    expect(access.loanInstallments.getDueBetweenByLoanIds).toHaveBeenCalledWith([10], '2027-01-01', '2027-03-31');
    expect(access.savingsInstallments.getDueBetweenByGoalIds).toHaveBeenCalledWith([1, 3], '2027-01-01', '2027-03-31');
  });

  it('adds locked maturities and collections but not the end of an immediate goal or a loan end', async () => {
    const result = await service.getCashFlowForecast(1, TODAY, 3);
    expect(result.months[2].events.map(e => [e.type, e.name])).toEqual([
      [CashFlowEventType.LentCollection, 'Prestado'],
      [CashFlowEventType.SavingsMaturity, 'CDA'],
    ]);
    expect(result.months[0].events.map(e => e.type)).toEqual([CashFlowEventType.LoanPayment]);
    expect(result.months[1].events.map(e => e.type)).toEqual([CashFlowEventType.SavingsContribution]);
  });

  it('reports overdue installments before the start date instead of projecting them', async () => {
    const result = await service.getCashFlowForecast(1, TODAY, 3);
    expect(result).toMatchObject({ overdueDebtCount: 1, overdueDebtAmount: 300 });
  });

  it('with an old balance starts on the first day of the month and flags it', async () => {
    jest.spyOn(service, 'getNetWorth').mockResolvedValue({ lastSnapshotDate: '2026-11-01' } as never);
    const result = await service.getCashFlowForecast(1, TODAY, 2);
    expect(result).toMatchObject({ startDate: '2027-01-01', balanceDate: '2026-11-01', staleBalances: true });
  });

  it('with manual parameters spends only the essential expense, and without any data says so', async () => {
    jest.spyOn(service, 'getFinancialHealth').mockResolvedValue(health({ source: 'manual', monthlyNetConsumption: null }) as never);
    expect(await service.getCashFlowForecast(1, TODAY, 1)).toMatchObject({ source: 'manual', monthlySpending: 400 });

    jest.spyOn(service, 'getFinancialHealth').mockResolvedValue(health({ source: 'manual', monthlyNetIncome: null, monthlyEssentialExpense: null, monthlyNetConsumption: null }) as never);
    expect(await service.getCashFlowForecast(1, TODAY, 1)).toMatchObject({ source: 'none', monthlySpending: null });
  });
});
