import { McpManagerService } from './mcp-manager.service';
import { UserManagerService } from './user-manager.service';
import { DashboardManagerService } from './dashboard-manager.service';
import { IConfigurationAccessService } from '../../access/contract/configurations';
import { TransactionManagerService } from './transaction.manager.service';
import { TravelManagerService } from './travel-manager.service';
import { AccountType, MaturityEventType, NetWorthItemType, NetWorthLiquidity, ProgressionType } from '../../utility/enums';
import { SavingsOverviewGoalModel, SavingsOverviewInstallmentModel, SavingsOverviewModel, SavingsOverviewTotalModel } from '../models/dashboard/savings-overview.model';
import { AccountOverviewModel, AccountsOverviewModel, AccountsOverviewTotalModel } from '../models/dashboard/accounts-overview.model';
import { MonthlyCashflowCategoryModel, MonthlyCashflowModel, MonthlyCashflowTotalsModel } from '../models/dashboard/monthly-cashflow.model';
import { NetWorthCurrencyModel, NetWorthInstitutionModel, NetWorthItemModel, NetWorthSummaryModel } from '../models/dashboard/net-worth-summary.model';
import { NetWorthHistoryCurrencyModel, NetWorthHistoryModel, NetWorthHistoryPointModel } from '../models/dashboard/net-worth-history.model';
import { MaturityCalendarModel, MaturityEventModel, MaturityMonthModel } from '../models/dashboard/maturity-calendar.model';
import { DebtsLoanModel, DebtsOverviewModel } from '../models/dashboard/debts-overview.model';
import { FinancialHealthModel, HealthIndicatorModel, HealthThresholdsModel } from '../models/dashboard/financial-health.model';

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

const ALL_TOOLS = [
  'whoami', 'get_net_worth', 'get_net_worth_history', 'get_upcoming_maturities', 'get_debts', 'get_financial_health',
  'get_savings_goals', 'get_accounts', 'get_monthly_summary', 'get_shared_balances',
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
  const service = new McpManagerService(
    userManager,
    dashboard as unknown as DashboardManagerService,
    configuration as unknown as IConfigurationAccessService,
    transactions as unknown as TransactionManagerService,
    travels as unknown as TravelManagerService,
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
    expect(prompts.map((p: { name: string }) => p.name)).toEqual(['revision_mensual']);

    const { messages } = (await call(rpc(4, 'prompts/get', { name: 'revision_mensual', arguments: { month: '2026-11' } }))).body.result;
    expect(messages[0].role).toBe('user');
    expect(messages[0].content.text).toContain('get_monthly_summary (month: 2026-11)');
    expect(messages[0].content.text).toContain('get_savings_goals');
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
