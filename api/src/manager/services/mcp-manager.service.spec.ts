import { McpManagerService } from './mcp-manager.service';
import { UserManagerService } from './user-manager.service';
import { DashboardManagerService } from './dashboard-manager.service';
import { IConfigurationAccessService } from '../../access/contract/configurations';
import { TransactionManagerService } from './transaction.manager.service';
import { TravelManagerService } from './travel-manager.service';
import { AccountType, AssetType, AssetValuationMethod, CashFlowEventType, MaturityEventType, NetWorthItemType, NetWorthLiquidity, ProgressionType } from '../../utility/enums';
import { SavingsOverviewGoalModel, SavingsOverviewInstallmentModel, SavingsOverviewModel, SavingsOverviewTotalModel } from '../models/dashboard/savings-overview.model';
import { AccountOverviewModel, AccountsOverviewModel, AccountsOverviewTotalModel } from '../models/dashboard/accounts-overview.model';
import { MonthlyCashflowCategoryModel, MonthlyCashflowModel, MonthlyCashflowTotalsModel } from '../models/dashboard/monthly-cashflow.model';
import { NetWorthCurrencyModel, NetWorthInstitutionModel, NetWorthItemModel, NetWorthSummaryModel } from '../models/dashboard/net-worth-summary.model';
import { NetWorthHistoryCurrencyModel, NetWorthHistoryModel, NetWorthHistoryPointModel } from '../models/dashboard/net-worth-history.model';
import { MaturityCalendarModel, MaturityEventModel, MaturityMonthModel } from '../models/dashboard/maturity-calendar.model';
import { DebtsLoanModel, DebtsOverviewModel } from '../models/dashboard/debts-overview.model';
import { FinancialHealthModel, HealthIndicatorModel, HealthThresholdsModel } from '../models/dashboard/financial-health.model';
import { CashFlowEventModel, CashFlowForecastModel, CashFlowMonthModel } from '../models/dashboard/cash-flow-forecast.model';
import { AssetModel } from '../models/assets';
import { BudgetCategoryModel, BudgetSummaryModel } from '../models/budgets';
import { PayoffPlanExcludedLoanModel, PayoffPlanLoanModel, PayoffPlanModel, PayoffPlanMonthModel, PayoffPlanMonthPaymentModel, PayoffPlanStrategyLoanModel, PayoffPlanStrategyModel } from '../models/loans';
import { RecurringExpenseModel, RecurringExpensesSummaryModel } from '../models/recurring-expenses';
import { YearInReviewResult } from '../../utility/helpers/year-in-review.helper';
import { AssetManagerService } from './asset-manager.service';
import { BudgetManagerService } from './budget-manager.service';
import { LoanManagerService } from './loan-manager.service';
import { RecurringExpenseManagerService } from './recurring-expense-manager.service';
import { WeeklyRemindersData, WeeklyRemindersManagerService } from './weekly-reminders-manager.service';
import { YearInReviewManagerService } from './year-in-review-manager.service';

const URL = 'http://localhost/api/mcp';
const HEADERS = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

const rpc = (id: number, method: string, params: object = {}) => ({ jsonrpc: '2.0', id, method, params });
const initialize = rpc(1, 'initialize', {
  protocolVersion: '2025-06-18',
  capabilities: {},
  clientInfo: { name: 'test', version: '1.0.0' },
});

// Supabase devuelve los numeric como texto: los modelos pueden traer strings aunque el tipo diga number
const n = (value: string) => value as unknown as number;

const netWorth = new NetWorthSummaryModel(
  [new NetWorthCurrencyModel(
    4, n('1500000'), 2000000, 500000,
    [new NetWorthInstitutionModel(7, 'Banco Uno', 2000000, 500000, 1500000,
      [{ liquidity: NetWorthLiquidity.Immediate, amount: 2000000 }],
      [
        new NetWorthItemModel(NetWorthItemType.Account, 31, 'Caja de ahorro', NetWorthLiquidity.Immediate, n('2000000'), null),
        new NetWorthItemModel(NetWorthItemType.BorrowedLoan, 32, 'Préstamo auto', null, -500000, '2027-06-30'),
      ])],
    [{ liquidity: NetWorthLiquidity.Immediate, amount: n('2000000') }],
    [{ type: NetWorthItemType.Account, amount: 2000000 }, { type: NetWorthItemType.BorrowedLoan, amount: -500000 }],
  )],
  '2026-12-01',
  1,
);

const history = new NetWorthHistoryModel(
  [new NetWorthHistoryCurrencyModel(4, [new NetWorthHistoryPointModel('2026-12', 1500000, 2000000, 500000, n('2000000'))])],
  '2026-01',
);

const event = (type: MaturityEventType, date: string, amount: number) =>
  new MaturityEventModel(type, date, 4, amount, 50, 'CDA', 7, 'Banco Uno', null, 'Viaje');
const calendar = new MaturityCalendarModel(
  [
    new MaturityMonthModel('2026-12', [], []),
    new MaturityMonthModel('2027-01', [{ currencyId: 4, amount: 3000000 }], [event(MaturityEventType.SavingsMaturity, '2027-01-15', 3000000)]),
    new MaturityMonthModel('2027-02', [{ currencyId: 2, amount: 100 }], [new MaturityEventModel(MaturityEventType.LentCollection, '2027-02-10', 2, 100, 60, 'Préstamo Juan', null, null, 'Juan', null)]),
  ],
  [event(MaturityEventType.LentCollection, '2026-11-10', 200000)],
);

const debts = new DebtsOverviewModel(
  [new DebtsLoanModel(32, 'Préstamo auto', 7, 'Banco Uno', 'Banco Uno', 4, n('500000'), 6, '2027-01-05', 90000, '2027-06-30', 1, 90000)],
  [],
  [{ currencyId: 4, borrowed: 500000, lent: 0, monthlyCommitted: 90000 }],
);

const health = new FinancialHealthModel(
  4, 2000000, 300000, 90000, 5000000, 1000000,
  new HealthIndicatorModel(2, 'bad'),
  new HealthIndicatorModel(6, 'warning'),
  new HealthIndicatorModel(1.8, 'good'),
  new HealthThresholdsModel(6, 3, 20, 10, 30, 40),
  'imported',
  ['2026-06', '2026-07'],
  [],
  null,
);

const savings = new SavingsOverviewModel(
  [
    new SavingsOverviewGoalModel(
      'CDA Banco Uno', ProgressionType.CDA, 1, 'Banco Uno', 4, n('10000000'), 10900000, 91.7, '2026-01-15', '2027-01-15',
      0, 0, null, 0, 0, 9, 900000, null, null, null, null, 'Auto',
    ),
    new SavingsOverviewGoalModel(
      'Ña 12', ProgressionType.Scheduled, 1, 'Itaú', 4, 600000, 1300000, 46.2, '2026-06-01', '2027-05-01',
      6, 12, new SavingsOverviewInstallmentModel('2026-12-01', 100000), 1, 100000, 8, 100000, null, null, null, null, null,
    ),
    new SavingsOverviewGoalModel(
      'Plazo fijo cobrado', ProgressionType.FixedDeposit, 5, 'Banco Uno', 2, 0, 1050, 0, '2025-06-01', '2026-06-01',
      0, 0, null, 0, 0, 5, 50, '2026-06-02', 1048, 48, 'Caja de ahorro USD', null,
    ),
    new SavingsOverviewGoalModel(
      'Cancelado', ProgressionType.Fixed, 4, null, 4, 0, 500000, 0, '2026-02-01', null, 0, 5, null, 0, 0, null, null, null, null, null, null, null,
    ),
  ],
  [new SavingsOverviewTotalModel(4, 10600000, 12200000)],
);

const accounts = new AccountsOverviewModel(
  '2026-12',
  [
    new AccountOverviewModel('Caja de ahorro', AccountType.SavingsAccount, 'Banco Uno', 4, n('2000000'), '2026-12', 0),
    new AccountOverviewModel('Efectivo', AccountType.Cash, null, 4, 300000, '2026-09', 3),
    new AccountOverviewModel('Cuenta USD', AccountType.Checking, 'Banco Uno', 2, null, null, null),
  ],
  [new AccountsOverviewTotalModel(4, 2300000)],
);

const monthTotals = (income: number, consumption: number) => new MonthlyCashflowTotalsModel(income, 0, consumption, 50000, consumption - 50000, 2000000, 500000);
const cashflow = new MonthlyCashflowModel(
  '2026-11', 4, true, '2026-12-03', 84,
  monthTotals(8000000, n('4500000')),
  2500000, 0, 900000,
  [new MonthlyCashflowCategoryModel('Supermercado', 1500000, true, 33.3), new MonthlyCashflowCategoryModel('Salidas', 600000, false, 13.3)],
  '2026-10', monthTotals(8000000, 4000000),
  ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'], monthTotals(7800000, 4200000),
);

// ==================== Fase 7 (#314) ====================

const forecast = new CashFlowForecastModel(
  4, 'imported', '2027-01-01', '2026-12-01', true, n('3000000'), 8000000, 6000000, 3000000, 6, 3,
  [
    new CashFlowMonthModel('2027-01', 3000000, 8000000, 6000000, 900000, 500000, 0, 3600000, 1.2, 'bad',
      [new CashFlowEventModel('2027-01-05', CashFlowEventType.LoanPayment, 'Préstamo auto', n('900000'))]),
    new CashFlowMonthModel('2027-02', 3600000, 8000000, 6000000, 900000, 500000, 3000000, 7200000, 2.4, 'bad',
      [new CashFlowEventModel('2027-02-15', CashFlowEventType.SavingsMaturity, 'CDA', 3000000)]),
  ],
  '2027-01', 3600000, null, 1, 90000,
);

const assetList = [
  new AssetModel(1, 4, 'Auto', AssetType.Vehicle, '2024-03-01', n('120000000'), AssetValuationMethod.Depreciation, null, 10, null, null, 'Patente ABC', n('90000000'), -30000000),
  new AssetModel(2, 4, 'Moto', AssetType.Vehicle, '2022-01-01', 15000000, AssetValuationMethod.Manual, 8000000, null, '2026-10-01', 9000000, null, 0, -6000000),
];

const budget = new BudgetSummaryModel('2027-01', 4, 'inProgress', '2027-01-01', 3, 500000, n('700000'), 100000, 800000, 0, 1, 'bad', [
  new BudgetCategoryModel('c1', 'Comida', true, 500000, 'myEvents', null, n('700000'), -200000, 140, 'bad', 450000),
  new BudgetCategoryModel('c2', 'Salidas', false, null, null, null, 0, null, null, null, 300000),
  new BudgetCategoryModel('c3', 'Ropa', false, null, null, null, 100000, null, null, null, null),
]);

const strategy = (name: 'current' | 'avalanche', debtFreeMonth: string, interest: number, saved: number) => new PayoffPlanStrategyModel(
  name, debtFreeMonth, 9, interest, 5000000 + interest, saved, name === 'current' ? 0 : 2, '2027-05', [
    new PayoffPlanStrategyLoanModel(32, 'Préstamo auto', '2027-09', interest - 100000),
    new PayoffPlanStrategyLoanModel(33, 'Tarjeta', '2027-03', 100000),
  ], '2027-02',
  [new PayoffPlanMonthModel('2027-02', 1200000, [new PayoffPlanMonthPaymentModel(33, n('700000'), false), new PayoffPlanMonthPaymentModel(32, 500000, false)])],
);
const payoffPlan = new PayoffPlanModel(4, [4, 2], 500000,
  [new PayoffPlanLoanModel(32, 'Préstamo auto', n('4000000'), 20, 500000, '2027-09'), new PayoffPlanLoanModel(33, 'Tarjeta', 1000000, 45, 200000, '2027-06')],
  [new PayoffPlanExcludedLoanModel(34, 'Ueno', 'overdue', 4700000, 1, 646071)],
  [strategy('current', '2027-09', 900000, 0), strategy('avalanche', '2027-07', 700000, 200000)],
);

const recurring = new RecurringExpensesSummaryModel(4, '2026-12-28', ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'], 300000, 80000, 1, 8000000, 3.8,
  [
    new RecurringExpenseModel('k1', 'c9', 'Servicios', 'Netflix', null, 'confirmed', n('80000'), 85000, '2026-12-10', 10, ['2026-10', '2026-11', '2026-12'],
      { percentage: 6.3, previousAmount: 80000, previousMonth: '2026-11' }),
    new RecurringExpenseModel('k2', 'c8', 'Deporte', '', 'Gimnasio', 'pending', 220000, 220000, '2026-12-05', 5, ['2026-10', '2026-11', '2026-12'], null),
  ],
  [new RecurringExpenseModel('k3', 'c7', 'Comida', 'Delivery', null, 'ignored', 50000, 50000, '2026-12-01', 1, ['2026-11', '2026-12'], null)],
);

const reminders: WeeklyRemindersData = {
  from: '2027-01-01',
  to: '2027-01-07',
  installments: [{ key: 'loan:32:2027-01-05', name: 'Préstamo auto', counterpartName: 'Banco Uno', dueDate: '2027-01-05', amount: 90000, overdueCount: 1, overdueAmount: n('90000') }],
  collections: [],
  maturities: [{ key: 'maturity:1:50:2027-01-03', date: '2027-01-03', type: MaturityEventType.SavingsMaturity, name: 'CDA', amount: 3000000 }],
  overdueMaturities: [],
  overBudget: [{ key: 'budget:c1:2027-01', name: 'Comida', spent: 700000, budget: 500000 }],
  forecast: null,
  staleBalances: { key: 'balances:2027-01', lastUpdate: '2026-11-20' },
};

const yearReview: YearInReviewResult = {
  year: 2026,
  inProgress: false,
  lastMonth: '2026-12',
  netWorth: { startMonth: '2025-12', start: 20000000, endMonth: '2026-12', end: 26000000, change: 6000000, changePercentage: 30, bestMonth: { month: '2026-11', change: 2000000 }, worstMonth: null, partial: false },
  savings: null,
  debts: null,
  spending: null,
  health: null,
};

const ALL_TOOLS = [
  'whoami', 'get_net_worth', 'get_net_worth_history', 'get_upcoming_maturities', 'get_debts', 'get_financial_health',
  'get_savings_goals', 'get_accounts', 'get_monthly_summary', 'get_shared_balances',
  'get_cash_flow_forecast', 'get_assets', 'get_budgets', 'get_debt_payoff_plan', 'get_recurring_expenses', 'get_reminders', 'get_year_in_review',
];

describe('McpManagerService', () => {
  const userManager = {
    getUserByEmail: jest.fn().mockResolvedValue({ id: 10, email: 'ana@test.com', name: 'Ana', surname: 'Pérez', token: 'secreto' }),
  } as unknown as UserManagerService;
  const dashboard = {
    getNetWorth: jest.fn().mockResolvedValue(netWorth),
    getNetWorthHistory: jest.fn().mockResolvedValue(history),
    getMaturityCalendar: jest.fn().mockResolvedValue(calendar),
    getDebtsOverview: jest.fn().mockResolvedValue(debts),
    getFinancialHealth: jest.fn().mockResolvedValue(health),
    getSavingsOverview: jest.fn().mockResolvedValue(savings),
    getAccountsOverview: jest.fn().mockResolvedValue(accounts),
    getMonthlyCashflow: jest.fn().mockResolvedValue(cashflow),
    getCashFlowForecast: jest.fn().mockResolvedValue(forecast),
    upsertFinancialSettings: jest.fn(),
  };
  const configuration = {
    getCurrencies: jest.fn().mockResolvedValue([{ id: 4, currencyCode: 'PYG' }, { id: 2, currencyCode: 'USD' }]),
  };
  const transactions = {
    getAllBalances: jest.fn().mockResolvedValue([
      { userId: 10, collaboratorId: 70, userOwes: 0, collaboratorOwes: n('150000'), netBalance: n('150000'), collaboratorInfo: { id: 70, name: 'Juan', surname: 'Gómez', email: 'juan@test.com' } },
      { userId: 10, collaboratorId: 71, userOwes: 80000, collaboratorOwes: 0, netBalance: -80000, collaboratorInfo: { id: 71, name: 'Lucía', surname: 'Ríos', email: null } },
    ]),
  };
  const travels = {
    getActiveTravels: jest.fn().mockResolvedValue([{ id: 5, name: 'Florianópolis' }, { id: 6, name: 'Viaje sin deudas' }]),
    getTravelMembers: jest.fn().mockImplementation(async (travelId: number) => [
      { id: travelId * 100 + 1, memberUserId: 10, collaboratorName: 'Ana' },
      { id: travelId * 100 + 2, memberUserId: 20, collaboratorName: 'Beto' },
    ]),
    getTravelBalancesByCurrency: jest.fn().mockImplementation(async (travelId: number) => travelId === 6 ? [] : [{
      currencyId: 2,
      detailedBalances: [{ memberId: 501, balance: n('-120') }, { memberId: 502, balance: 120 }],
      simplifiedBalances: [
        { memberId: 501, memberName: 'Ana', settlements: [{ otherMemberId: 502, otherMemberName: 'Beto', amount: 120, direction: 'owes' }] },
        { memberId: 502, memberName: 'Beto', settlements: [{ otherMemberId: 501, otherMemberName: 'Ana', amount: 120, direction: 'receives' }] },
      ],
    }]),
  };
  const assetManager = { getAll: jest.fn().mockResolvedValue(assetList), create: jest.fn() };
  const budgetManager = { getSummary: jest.fn().mockResolvedValue(budget), save: jest.fn() };
  const loanManager = { getPayoffPlan: jest.fn().mockResolvedValue(payoffPlan) };
  const recurringManager = { getSummary: jest.fn().mockResolvedValue(recurring), save: jest.fn() };
  const remindersManager = { getReminders: jest.fn().mockResolvedValue(reminders), sendAll: jest.fn() };
  const yearInReviewManager = { getYearInReview: jest.fn().mockResolvedValue(yearReview), sendAll: jest.fn() };
  const service = new McpManagerService(
    userManager,
    dashboard as unknown as DashboardManagerService,
    configuration as unknown as IConfigurationAccessService,
    transactions as unknown as TransactionManagerService,
    travels as unknown as TravelManagerService,
    assetManager as unknown as AssetManagerService,
    budgetManager as unknown as BudgetManagerService,
    loanManager as unknown as LoanManagerService,
    recurringManager as unknown as RecurringExpenseManagerService,
    remindersManager as unknown as WeeklyRemindersManagerService,
    yearInReviewManager as unknown as YearInReviewManagerService,
  );
  const user = { id: 10, email: 'ana@test.com' };

  // Sin sesión: cada pedido es independiente, igual que en Azure Functions
  const call = async (body: object) => {
    const response = await service.handle(user, new Request(URL, { method: 'POST', headers: HEADERS }), body);
    return { status: response.status, contentType: response.headers.get('content-type'), body: await response.json() };
  };
  const callTool = async (name: string, args: object = {}) => (await call(rpc(9, 'tools/call', { name, arguments: args }))).body.result;

  beforeEach(() => jest.clearAllMocks());

  // ==================== Protocolo ====================

  it('responde initialize en JSON, sin SSE ni sesión', async () => {
    const result = await call(initialize);

    expect(result.status).toBe(200);
    expect(result.contentType).toContain('application/json');
    expect(result.body.result.serverInfo.name).toBe('my-events');
  });

  it.each(['GET', 'DELETE'])('rechaza %s con 405: sin sesión no hay stream ni sesión que cerrar', async method => {
    const response = await service.handle(user, new Request(URL, { method, headers: { accept: 'text/event-stream' } }), undefined);

    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('POST');
  });

  it('cada pedido es independiente: un tools/call sin initialize previo funciona', async () => {
    const result = await call(rpc(4, 'tools/call', { name: 'whoami', arguments: {} }));

    expect(result.status).toBe(200);
    expect(result.body.result.isError).toBeFalsy();
  });

  it('una tool inexistente devuelve error sin romper el servidor', async () => {
    const result = await call(rpc(5, 'tools/call', { name: 'borrar_todo', arguments: {} }));

    expect(result.body.error ?? result.body.result?.isError).toBeTruthy();
  });

  // ==================== Catálogo ====================

  it('expone solo tools de lectura, con descripción', async () => {
    const { tools } = (await call(rpc(2, 'tools/list'))).body.result;

    expect(tools.map((t: { name: string }) => t.name).sort()).toEqual([...ALL_TOOLS].sort());
    tools.forEach((tool: { description: string; annotations: Record<string, boolean> }) => {
      expect(tool.annotations.readOnlyHint).toBe(true);
      expect(tool.annotations.destructiveHint).toBe(false);
      expect(tool.description.length).toBeGreaterThan(40);
    });
  });

  it('ninguna tool escribe: usar todas no toca la configuración del usuario', async () => {
    for (const name of ALL_TOOLS) {
      await callTool(name);
    }

    expect(dashboard.upsertFinancialSettings).not.toHaveBeenCalled();
    expect(assetManager.create).not.toHaveBeenCalled();
    expect(budgetManager.save).not.toHaveBeenCalled();
    expect(recurringManager.save).not.toHaveBeenCalled();
    expect(remindersManager.sendAll).not.toHaveBeenCalled();
    expect(yearInReviewManager.sendAll).not.toHaveBeenCalled();
  });

  // ==================== whoami ====================

  it('whoami devuelve el usuario del token sin datos sensibles', async () => {
    const result = await callTool('whoami');

    expect(result.structuredContent).toEqual({ name: 'Ana Pérez', email: 'ana@test.com' });
    expect(JSON.stringify(result)).not.toContain('secreto');
  });

  // ==================== Patrimonio ====================

  it('get_net_worth consulta con el usuario del token y devuelve montos numéricos con código de moneda', async () => {
    const result = await callTool('get_net_worth');

    expect(dashboard.getNetWorth).toHaveBeenCalledWith(10, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    const pyg = result.structuredContent.currencies[0];
    expect(pyg.currency).toBe('PYG');
    expect(pyg.total).toBe(1500000);
    expect(pyg.byLiquidity).toEqual({ immediate: 2000000 });
    expect(pyg.institutions[0].items[0]).toEqual({
      type: 'account', name: 'Caja de ahorro', liquidity: 'immediate', amount: 2000000, availableDate: null,
    });
    expect(result.structuredContent.lastBalanceDate).toBe('2026-12-01');
  });

  it('el texto que lee el modelo es el mismo JSON que structuredContent', async () => {
    const result = await callTool('get_net_worth');

    expect(JSON.parse(result.content[0].text)).toEqual(result.structuredContent);
  });

  it('get_net_worth_history pasa months y el día de hoy', async () => {
    const result = await callTool('get_net_worth_history', { months: 6 });

    expect(dashboard.getNetWorthHistory).toHaveBeenCalledWith(10, expect.stringMatching(DATE_KEY), 6);
    expect(result.structuredContent.currencies[0].points[0]).toEqual({
      month: '2026-12', total: 1500000, assets: 2000000, liabilities: 500000, liquid: 2000000,
    });
  });

  it('get_net_worth_history sin months deja el valor por defecto al dashboard', async () => {
    await callTool('get_net_worth_history');

    expect(dashboard.getNetWorthHistory).toHaveBeenCalledWith(10, expect.stringMatching(DATE_KEY), undefined);
  });

  it.each([0, 37, 2.5])('get_net_worth_history rechaza months = %p sin consultar', async months => {
    const result = await callTool('get_net_worth_history', { months });

    expect(result.isError).toBe(true);
    expect(dashboard.getNetWorthHistory).not.toHaveBeenCalled();
  });

  // ==================== Vencimientos ====================

  it('get_upcoming_maturities sin month devuelve solo los meses con eventos y los atrasados', async () => {
    const result = await callTool('get_upcoming_maturities');

    expect(dashboard.getMaturityCalendar).toHaveBeenCalledWith(10, expect.stringMatching(DATE_KEY));
    const data = result.structuredContent;
    expect(data.months.map((m: { month: string }) => m.month)).toEqual(['2027-01', '2027-02']);
    expect(data.months[0].events[0]).toMatchObject({ type: 'savings_maturity', currency: 'PYG', amount: 3000000, institution: 'Banco Uno' });
    expect(data.months[1].events[0]).toMatchObject({ type: 'lent_collection', currency: 'USD', counterpart: 'Juan' });
    expect(data.overdue).toHaveLength(1);
    expect(data).toMatchObject({ calendarFrom: '2026-12', calendarTo: '2027-02' });
  });

  it('get_upcoming_maturities con month devuelve solo ese mes', async () => {
    const result = await callTool('get_upcoming_maturities', { month: '2027-02' });

    expect(result.structuredContent.months).toHaveLength(1);
    expect(result.structuredContent.months[0].totals).toEqual([{ currency: 'USD', amount: 100 }]);
  });

  it.each(['2027-13', '2027-1', 'enero'])('get_upcoming_maturities rechaza month = %p', async month => {
    const result = await callTool('get_upcoming_maturities', { month });

    expect(result.isError).toBe(true);
    expect(dashboard.getMaturityCalendar).not.toHaveBeenCalled();
  });

  // ==================== Deudas ====================

  it('get_debts devuelve deudas y totales por moneda sin ids internos', async () => {
    const result = await callTool('get_debts');

    expect(dashboard.getDebtsOverview).toHaveBeenCalledWith(10, expect.stringMatching(DATE_KEY));
    expect(result.structuredContent.borrowed[0]).toEqual({
      name: 'Préstamo auto', counterpart: 'Banco Uno', institution: 'Banco Uno', currency: 'PYG', currentBalance: 500000,
      remainingInstallments: 6, nextDueDate: '2027-01-05', nextAmount: 90000, expectedEndDate: '2027-06-30', overdueCount: 1, overdueAmount: 90000,
    });
    expect(result.structuredContent.totals).toEqual([{ currency: 'PYG', borrowed: 500000, lent: 0, monthlyCommitted: 90000 }]);
  });

  // ==================== Salud financiera ====================

  it('get_financial_health devuelve indicadores con estado, datos de entrada y umbrales', async () => {
    const result = await callTool('get_financial_health');

    expect(dashboard.getFinancialHealth).toHaveBeenCalledWith(10, expect.stringMatching(DATE_KEY));
    const data = result.structuredContent;
    expect(data.currency).toBe('PYG');
    expect(data.source).toBe('imported');
    expect(data.indicators).toEqual({
      cushionMonths: { value: 2, status: 'bad' },
      savingsRatePercentage: { value: 6, status: 'warning' },
      debtRatePercentage: { value: 1.8, status: 'good' },
    });
    expect(data.inputs).toMatchObject({ liquidImmediate: 2000000, monthlyNetIncome: 5000000, monthlyNetConsumption: null });
  });

  // ==================== Ahorros (#300) ====================

  it('get_savings_goals devuelve por defecto las metas en curso, con tipo y estado en texto y sin ids', async () => {
    const result = await callTool('get_savings_goals');

    expect(dashboard.getSavingsOverview).toHaveBeenCalledWith(10, expect.stringMatching(DATE_KEY));
    const data = result.structuredContent;
    expect(data.filter).toBe('active');
    expect(data.goals.map((g: { name: string }) => g.name)).toEqual(['CDA Banco Uno', 'Ña 12']);
    expect(data.goals[0]).toMatchObject({
      type: 'cda', status: 'active', institution: 'Banco Uno', currency: 'PYG', saved: 10000000, target: 10900000,
      progressPercentage: 91.7, maturityDate: '2027-01-15', installments: null, estimatedYield: 900000, payout: null, plannedDestination: 'Auto',
    });
    expect(data.goals[1].installments).toEqual({ paid: 6, total: 12, next: { dueDate: '2026-12-01', amount: 100000 }, overdueCount: 1, overdueAmount: 100000 });
    expect(data.totals).toEqual([{ currency: 'PYG', saved: 10600000, target: 12200000 }]);
    expect(JSON.stringify(data)).not.toMatch(/"id"|Id"/);
  });

  it('get_savings_goals con completed muestra lo cobrado con el rendimiento real y la cuenta de acreditación', async () => {
    const result = await callTool('get_savings_goals', { status: 'completed' });

    expect(result.structuredContent.goals).toEqual([expect.objectContaining({
      name: 'Plazo fijo cobrado', type: 'fixed_deposit', status: 'withdrawn', currency: 'USD',
      payout: { date: '2026-06-02', amount: 1048, actualYield: 48, creditedTo: 'Caja de ahorro USD' },
    })]);
  });

  it('get_savings_goals con all incluye las canceladas y rechaza un estado desconocido', async () => {
    expect((await callTool('get_savings_goals', { status: 'all' })).structuredContent.goals).toHaveLength(4);

    const invalid = await callTool('get_savings_goals', { status: 'borradas' });
    expect(invalid.isError).toBe(true);
  });

  // ==================== Cuentas (#300) ====================

  it('get_accounts devuelve el último saldo y cuántas cuentas están desactualizadas', async () => {
    const result = await callTool('get_accounts');

    expect(dashboard.getAccountsOverview).toHaveBeenCalledWith(10, expect.stringMatching(DATE_KEY));
    const data = result.structuredContent;
    expect(data.outdatedCount).toBe(2);
    expect(data.accounts[0]).toEqual({
      name: 'Caja de ahorro', type: 'savings_account', institution: 'Banco Uno', currency: 'PYG', balance: 2000000, balanceMonth: '2026-12', monthsSinceUpdate: 0,
    });
    expect(data.accounts[2]).toMatchObject({ type: 'checking', currency: 'USD', balance: null, monthsSinceUpdate: null });
    expect(data.totals).toEqual([{ currency: 'PYG', balance: 2300000 }]);
  });

  // ==================== Resumen del mes (#300) ====================

  it('get_monthly_summary pasa el mes y devuelve totales, categorías y comparaciones', async () => {
    const result = await callTool('get_monthly_summary', { month: '2026-11' });

    expect(dashboard.getMonthlyCashflow).toHaveBeenCalledWith(10, expect.stringMatching(DATE_KEY), '2026-11');
    const data = result.structuredContent;
    expect(data).toMatchObject({ month: '2026-11', currency: 'PYG', isComplete: true, lastImportedDate: '2026-12-03', movementCount: 84 });
    expect(data.totals).toMatchObject({ income: 8000000, consumption: 4500000, netConsumption: 4450000, nonEssentialExpense: 2500000, otherTransfersOut: 900000 });
    expect(data.topCategories[0]).toEqual({ name: 'Supermercado', amount: 1500000, isEssential: true, sharePercentage: 33.3 });
    expect(data.previousMonth.month).toBe('2026-10');
    expect(data.average.months).toHaveLength(6);
  });

  it('get_monthly_summary sin month deja que el dashboard elija el último mes importado', async () => {
    await callTool('get_monthly_summary');

    expect(dashboard.getMonthlyCashflow).toHaveBeenCalledWith(10, expect.stringMatching(DATE_KEY), undefined);
  });

  it.each(['2026-13', 'noviembre'])('get_monthly_summary rechaza month = %p sin consultar', async month => {
    const result = await callTool('get_monthly_summary', { month });

    expect(result.isError).toBe(true);
    expect(dashboard.getMonthlyCashflow).not.toHaveBeenCalled();
  });

  // ==================== Gastos compartidos (#300) ====================

  it('get_shared_balances devuelve quién debe a quién y, en cada viaje activo, solo lo del usuario del token', async () => {
    const result = await callTool('get_shared_balances');

    expect(transactions.getAllBalances).toHaveBeenCalledWith(10);
    expect(travels.getActiveTravels).toHaveBeenCalledWith(10);
    expect(travels.getTravelBalancesByCurrency).toHaveBeenCalledWith(5, 10);
    const data = result.structuredContent;
    expect(data.collaborators).toEqual([
      { name: 'Juan Gómez', currency: 'PYG', direction: 'owes_you', amount: 150000, theyOweYou: 150000, youOweThem: 0 },
      { name: 'Lucía Ríos', currency: 'PYG', direction: 'you_owe', amount: 80000, theyOweYou: 0, youOweThem: 80000 },
    ]);
    // El viaje sin saldos no aparece; del otro, solo las deudas de Ana (memberUserId 10)
    expect(data.travels).toEqual([{
      name: 'Florianópolis',
      balances: [{ currency: 'USD', yourBalance: -120, settlements: [{ with: 'Beto', direction: 'you_owe', amount: 120 }] }],
    }]);
    expect(JSON.stringify(data)).not.toContain('juan@test.com');
  });

  // ==================== Prompt ====================

  it('publica el prompt de revisión mensual y lo arma con el mes pedido', async () => {
    const { prompts } = (await call(rpc(3, 'prompts/list'))).body.result;
    expect(prompts.map((p: { name: string }) => p.name)).toEqual(['revision_mensual', 'resumen_anual']);

    const { messages } = (await call(rpc(4, 'prompts/get', { name: 'revision_mensual', arguments: { month: '2026-11' } }))).body.result;
    expect(messages[0].role).toBe('user');
    expect(messages[0].content.text).toContain('get_monthly_summary (month: 2026-11)');
    expect(messages[0].content.text).toContain('get_savings_goals');
    expect(messages[0].content.text).toContain('get_budgets (month: 2026-11)');
    expect(messages[0].content.text).toContain('get_cash_flow_forecast');
    expect(messages[0].content.text).toContain('get_reminders');
  });
  it('publica el prompt de resumen anual y lo arma con el año pedido', async () => {
    const { messages } = (await call(rpc(4, 'prompts/get', { name: 'resumen_anual', arguments: { year: '2026' } }))).body.result;

    expect(messages[0].content.text).toContain('get_year_in_review (year: 2026)');
  });

  // ==================== Planificación y proyección (#314) ====================

  it('get_cash_flow_forecast pasa months y devuelve los meses con eventos en texto', async () => {
    const result = await callTool('get_cash_flow_forecast', { months: 6 });

    expect(dashboard.getCashFlowForecast).toHaveBeenCalledWith(10, expect.stringMatching(DATE_KEY), 6);
    const data = result.structuredContent;
    expect(data).toMatchObject({ currency: 'PYG', source: 'imported', staleBalances: true, openingBalance: 3000000, lowest: { month: '2027-01', balance: 3600000 } });
    expect(data.months[0].events[0]).toEqual({ date: '2027-01-05', type: 'loan_payment', name: 'Préstamo auto', amount: 900000 });
    expect(data.months[1].events[0].type).toBe('savings_maturity');
    expect(data.overdueDebt).toEqual({ count: 1, amount: 90000 });
  });

  it('get_assets suma solo los bienes que todavía tiene y muestra los vendidos aparte', async () => {
    const result = await callTool('get_assets');

    expect(assetManager.getAll).toHaveBeenCalledWith(10, expect.stringMatching(DATE_KEY));
    const data = result.structuredContent;
    expect(data.totals).toEqual([{ currency: 'PYG', value: 90000000, purchasePrice: 120000000 }]);
    expect(data.assets).toEqual([expect.objectContaining({ name: 'Auto', type: 'vehicle', valuation: 'depreciation', value: 90000000, valueChange: -30000000 })]);
    expect(data.sold).toEqual([expect.objectContaining({ name: 'Moto', soldDate: '2026-10-01', salePrice: 9000000, value: 0 })]);
    expect(JSON.stringify(data)).not.toContain('"id"');
  });

  it('get_budgets pasa el mes y deja afuera las categorías sin tope ni gasto', async () => {
    const result = await callTool('get_budgets', { month: '2027-01' });

    expect(budgetManager.getSummary).toHaveBeenCalledWith(10, expect.stringMatching(DATE_KEY), '2027-01');
    const data = result.structuredContent;
    expect(data).toMatchObject({ month: '2027-01', currency: 'PYG', state: 'inProgress', overBudgetCount: 1, status: 'bad' });
    expect(data.totals.spentInBudgetedCategories).toBe(700000);
    expect(data.categories.map((c: { name: string }) => c.name)).toEqual(['Comida', 'Ropa']);
    expect(data.categories[0]).toMatchObject({ budget: 500000, budgetSource: 'myEvents', spent: 700000, remaining: -200000, status: 'bad', suggestedBudget: 450000 });
  });

  it('get_budgets rechaza un mes con formato inválido', async () => {
    const result = await callTool('get_budgets', { month: '2027-13' });

    expect(result?.isError ?? true).toBe(true);
    expect(budgetManager.getSummary).not.toHaveBeenCalled();
  });

  it('get_debt_payoff_plan traduce la moneda ISO, pasa el extra y nombra los préstamos en el cronograma', async () => {
    const result = await callTool('get_debt_payoff_plan', { extra: 500000, currency: 'USD' });

    expect(loanManager.getPayoffPlan).toHaveBeenCalledWith(10, expect.stringMatching(DATE_KEY), 500000, 2);
    const data = result.structuredContent;
    expect(data.currenciesWithDebt).toEqual(['PYG', 'USD']);
    expect(data.excluded).toEqual([{ name: 'Ueno', reason: 'overdue', balance: 4700000, overdueCount: 1, overdueAmount: 646071 }]);
    const avalanche = data.strategies.find((s: { strategy: string }) => s.strategy === 'avalanche');
    expect(avalanche).toMatchObject({ debtFreeMonth: '2027-07', interestSaved: 200000, monthsSaved: 2 });
    expect(avalanche.payoffOrder.map((l: { name: string }) => l.name)).toEqual(['Tarjeta', 'Préstamo auto']);
    expect(avalanche.nextMonths[0].payments[0]).toEqual({ loan: 'Tarjeta', amount: 700000, paidOff: false });
    expect(JSON.stringify(data)).not.toContain('loanId');
  });

  it('get_debt_payoff_plan sin argumentos simula sin extra y con la moneda por defecto', async () => {
    await callTool('get_debt_payoff_plan');

    expect(loanManager.getPayoffPlan).toHaveBeenCalledWith(10, expect.stringMatching(DATE_KEY), 0, undefined);
  });

  it('get_debt_payoff_plan con una moneda que no existe devuelve error sin consultar', async () => {
    const result = await callTool('get_debt_payoff_plan', { currency: 'EUR' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('EUR');
    expect(loanManager.getPayoffPlan).not.toHaveBeenCalled();
  });

  it('get_recurring_expenses devuelve los recurrentes con su nombre y solo cuenta los ignorados', async () => {
    const result = await callTool('get_recurring_expenses');

    expect(recurringManager.getSummary).toHaveBeenCalledWith(10, expect.stringMatching(DATE_KEY));
    const data = result.structuredContent;
    expect(data).toMatchObject({ currency: 'PYG', monthlyTotal: 300000, pendingReviewCount: 1, incomePercentage: 3.8, ignoredCount: 1 });
    expect(data.items.map((i: { name: string }) => i.name)).toEqual(['Netflix', 'Gimnasio']);
    expect(data.items[0]).toMatchObject({ status: 'confirmed', averageAmount: 80000, monthsSeen: 3, increase: { percentage: 6.3, previousAmount: 80000, previousMonth: '2026-11' } });
    expect(JSON.stringify(data)).not.toContain('Delivery');
  });

  it('get_reminders devuelve lo de la semana y lo atrasado sin las claves internas', async () => {
    const result = await callTool('get_reminders');

    expect(remindersManager.getReminders).toHaveBeenCalledWith(10, expect.stringMatching(DATE_KEY));
    const data = result.structuredContent;
    expect(data).toMatchObject({ from: '2027-01-01', to: '2027-01-07', currency: 'PYG', isEmpty: false });
    expect(data.installmentsToPay).toEqual([{ name: 'Préstamo auto', counterpart: 'Banco Uno', dueDate: '2027-01-05', amount: 90000, overdueCount: 1, overdueAmount: 90000 }]);
    expect(data.maturities[0]).toEqual({ date: '2027-01-03', type: 'savings_maturity', name: 'CDA', amount: 3000000 });
    expect(data.overBudget).toEqual([{ category: 'Comida', spent: 700000, budget: 500000 }]);
    expect(data.staleBalances).toEqual({ lastUpdate: '2026-11-20' });
    expect(JSON.stringify(data)).not.toContain('key');
  });

  it('get_reminders sin nada pendiente avisa con isEmpty', async () => {
    remindersManager.getReminders.mockResolvedValueOnce({
      ...reminders, installments: [], maturities: [], overBudget: [], staleBalances: null,
    });

    const result = await callTool('get_reminders');

    expect(result.structuredContent.isEmpty).toBe(true);
  });

  it('get_year_in_review sin año usa el último año terminado', async () => {
    const result = await callTool('get_year_in_review');

    const [, year, today] = yearInReviewManager.getYearInReview.mock.calls[0];
    expect(year).toBe(Number(today.substring(0, 4)) - 1);
    expect(yearInReviewManager.getYearInReview).toHaveBeenCalledWith(10, year, expect.stringMatching(DATE_KEY));
    expect(result.structuredContent).toMatchObject({ currency: 'PYG', year: 2026, inProgress: false, netWorth: { change: 6000000 } });
  });

  it('get_year_in_review rechaza un año futuro sin consultar', async () => {
    const result = await callTool('get_year_in_review', { year: 2999 });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('2999');
    expect(yearInReviewManager.getYearInReview).not.toHaveBeenCalled();
  });


  // ==================== Errores ====================

  it('si el dashboard falla, la tool devuelve error y el servidor sigue respondiendo', async () => {
    dashboard.getDebtsOverview.mockRejectedValueOnce(new Error('supabase caído'));

    const failed = await callTool('get_debts');
    const next = await callTool('get_debts');

    expect(failed.isError).toBe(true);
    expect(next.isError).toBeFalsy();
  });
});
