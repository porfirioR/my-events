import { McpDashboardFormatter } from './mcp-dashboard.formatter';
import { NetWorthItemType, NetWorthLiquidity } from '../../utility/enums';
import { NetWorthCurrencyModel, NetWorthInstitutionModel, NetWorthSummaryModel } from '../models/dashboard/net-worth-summary.model';
import { MaturityCalendarModel, MaturityMonthModel } from '../models/dashboard/maturity-calendar.model';
import { FinancialHealthModel, HealthIndicatorModel, HealthThresholdsModel } from '../models/dashboard/financial-health.model';

describe('McpDashboardFormatter', () => {
  describe('today (hora de Paraguay, UTC-3)', () => {
    it('a las 23:00 de Paraguay sigue siendo el mismo día aunque en UTC ya sea mañana', () => {
      expect(McpDashboardFormatter.today(new Date('2026-12-17T02:00:00Z'))).toBe('2026-12-16');
    });

    it('a la madrugada de Paraguay ya es el día nuevo', () => {
      expect(McpDashboardFormatter.today(new Date('2026-12-17T03:30:00Z'))).toBe('2026-12-17');
    });

    it('cambia de año con la hora local', () => {
      expect(McpDashboardFormatter.today(new Date('2027-01-01T02:59:00Z'))).toBe('2026-12-31');
    });
  });

  it('una moneda sin código conocido se identifica por su id', () => {
    const model = new NetWorthSummaryModel([new NetWorthCurrencyModel(99, 10, 10, 0, [], [], [])], null, 0);

    expect(McpDashboardFormatter.netWorth(model, new Map()).currencies[0].currency).toBe('currency_99');
  });

  it('una entidad sin nombre (cuentas sin entidad) se muestra como "Sin entidad"', () => {
    const model = new NetWorthSummaryModel(
      [new NetWorthCurrencyModel(4, 10, 10, 0, [new NetWorthInstitutionModel(null, null, 10, 0, 10, [], [])], [], [])],
      null,
      0,
    );

    expect(McpDashboardFormatter.netWorth(model, new Map([[4, 'PYG']])).currencies[0].institutions[0].name).toBe('Sin entidad');
  });

  it('los tipos y liquideces se traducen a texto, y las deudas quedan sin liquidez', () => {
    const model = new NetWorthSummaryModel(
      [new NetWorthCurrencyModel(4, 0, 0, 0, [], [
        { liquidity: NetWorthLiquidity.Days, amount: 1 },
        { liquidity: NetWorthLiquidity.Locked, amount: 2 },
        { liquidity: NetWorthLiquidity.Receivable, amount: 3 },
      ], [
        { type: NetWorthItemType.Savings, amount: 4 },
        { type: NetWorthItemType.LentLoan, amount: 5 },
      ])],
      null,
      0,
    );

    const pyg = McpDashboardFormatter.netWorth(model, new Map([[4, 'PYG']])).currencies[0];

    expect(pyg.byLiquidity).toEqual({ days: 1, locked: 2, receivable: 3 });
    expect(pyg.byType).toEqual({ savings: 4, lent_loan: 5 });
  });

  it('vencimientos: un month fuera del calendario devuelve la lista vacía y el rango disponible', () => {
    const model = new MaturityCalendarModel([new MaturityMonthModel('2026-12', [], [])], []);

    expect(McpDashboardFormatter.maturities(model, new Map(), '2030-01')).toEqual({
      calendarFrom: '2026-12', calendarTo: '2026-12', months: [], overdue: [],
    });
  });

  it('salud financiera: sin ingreso cargado los indicadores quedan en null y los montos opcionales también', () => {
    const model = new FinancialHealthModel(
      4, 0, 0, 0, null, null,
      new HealthIndicatorModel(null, null),
      new HealthIndicatorModel(null, null),
      new HealthIndicatorModel(null, null),
      new HealthThresholdsModel(6, 3, 20, 10, 30, 40),
      'manual', [], ['2026-06'], null,
    );

    const data = McpDashboardFormatter.financialHealth(model, new Map([[4, 'PYG']]));

    expect(data.indicators.cushionMonths).toEqual({ value: null, status: null });
    expect(data.inputs.monthlyNetIncome).toBeNull();
    expect(data.missingImportedMonths).toEqual(['2026-06']);
  });
});
