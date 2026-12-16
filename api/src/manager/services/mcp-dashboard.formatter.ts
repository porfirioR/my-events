import { MaturityEventType, NetWorthItemType, NetWorthLiquidity } from '../../utility/enums';
import { NetWorthSummaryModel } from '../models/dashboard/net-worth-summary.model';
import { NetWorthHistoryModel } from '../models/dashboard/net-worth-history.model';
import { MaturityCalendarModel, MaturityEventModel } from '../models/dashboard/maturity-calendar.model';
import { DebtsLoanModel, DebtsOverviewModel } from '../models/dashboard/debts-overview.model';
import { FinancialHealthModel } from '../models/dashboard/financial-health.model';

// Conector de Claude (#235): pasa los modelos del dashboard a JSON compacto para las tools del MCP.
// Sin ids internos y con la moneda (código ISO) y los enums como texto, para que Claude los entienda sin contexto.

// Hora de Paraguay: el servidor está en UTC y a la noche ya sería mañana (igual que el today del SPA)
const USER_TIME_ZONE = 'America/Asuncion';

const LIQUIDITY_NAMES: Record<NetWorthLiquidity, string> = {
  [NetWorthLiquidity.Immediate]: 'immediate',
  [NetWorthLiquidity.Days]: 'days',
  [NetWorthLiquidity.Locked]: 'locked',
  [NetWorthLiquidity.Receivable]: 'receivable',
};

const ITEM_TYPE_NAMES: Record<NetWorthItemType, string> = {
  [NetWorthItemType.Account]: 'account',
  [NetWorthItemType.Savings]: 'savings',
  [NetWorthItemType.LentLoan]: 'lent_loan',
  [NetWorthItemType.BorrowedLoan]: 'borrowed_loan',
};

const MATURITY_TYPE_NAMES: Record<MaturityEventType, string> = {
  [MaturityEventType.SavingsMaturity]: 'savings_maturity',
  [MaturityEventType.RotatingPayout]: 'rotating_payout',
  [MaturityEventType.LentCollection]: 'lent_collection',
  [MaturityEventType.LoanEnd]: 'loan_end',
};

// Código ISO de cada moneda por id (ej. 4 → 'PYG')
export type CurrencyCodes = Map<number, string>;

export class McpDashboardFormatter {
  // 'YYYY-MM-DD' en Paraguay
  public static today = (now: Date = new Date()): string =>
    new Intl.DateTimeFormat('en-CA', { timeZone: USER_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

  public static netWorth = (model: NetWorthSummaryModel, codes: CurrencyCodes) => ({
    lastBalanceDate: model.lastSnapshotDate,
    accountsWithoutBalance: model.accountsWithoutBalance,
    currencies: model.currencies.map(c => ({
      currency: this.currency(c.currencyId, codes),
      total: this.amount(c.total),
      assets: this.amount(c.assets),
      liabilities: this.amount(c.liabilities),
      byLiquidity: this.toRecord(c.byLiquidity.map(l => [LIQUIDITY_NAMES[l.liquidity] ?? String(l.liquidity), l.amount])),
      byType: this.toRecord(c.byType.map(t => [ITEM_TYPE_NAMES[t.type] ?? String(t.type), t.amount])),
      institutions: c.byInstitution.map(i => ({
        name: i.institutionName ?? 'Sin entidad',
        total: this.amount(i.total),
        assets: this.amount(i.assets),
        liabilities: this.amount(i.liabilities),
        items: i.items.map(x => ({
          type: ITEM_TYPE_NAMES[x.type] ?? String(x.type),
          name: x.name,
          liquidity: x.liquidity === null ? null : LIQUIDITY_NAMES[x.liquidity] ?? String(x.liquidity),
          amount: this.amount(x.amount),
          availableDate: x.availableDate,
        })),
      })),
    })),
  });

  public static netWorthHistory = (model: NetWorthHistoryModel, codes: CurrencyCodes) => ({
    firstBalanceMonth: model.firstBalanceMonth,
    currencies: model.currencies.map(c => ({
      currency: this.currency(c.currencyId, codes),
      points: c.points.map(p => ({
        month: p.month,
        total: this.amount(p.total),
        assets: this.amount(p.assets),
        liabilities: this.amount(p.liabilities),
        liquid: this.amount(p.liquid),
      })),
    })),
  });

  // Solo los meses con algo que vence; con month, únicamente ese mes. Los atrasados van siempre
  public static maturities = (model: MaturityCalendarModel, codes: CurrencyCodes, month?: string) => {
    const event = (e: MaturityEventModel) => ({
      type: MATURITY_TYPE_NAMES[e.type] ?? String(e.type),
      date: e.date,
      name: e.name,
      currency: this.currency(e.currencyId, codes),
      amount: this.amount(e.amount),
      institution: e.institutionName,
      counterpart: e.counterpartName,
      plannedDestination: e.plannedDestination,
    });
    const months = model.months
      .filter(m => (month ? m.month === month : m.events.length > 0))
      .map(m => ({
        month: m.month,
        totals: m.totals.map(t => ({ currency: this.currency(t.currencyId, codes), amount: this.amount(t.amount) })),
        events: m.events.map(event),
      }));
    return {
      calendarFrom: model.months[0]?.month ?? null,
      calendarTo: model.months.at(-1)?.month ?? null,
      months,
      overdue: model.overdue.map(event),
    };
  };

  public static debts = (model: DebtsOverviewModel, codes: CurrencyCodes) => {
    const loan = (l: DebtsLoanModel) => ({
      name: l.name,
      counterpart: l.counterpartName,
      institution: l.institutionName,
      currency: this.currency(l.currencyId, codes),
      currentBalance: this.amount(l.currentBalance),
      remainingInstallments: l.remainingInstallments,
      nextDueDate: l.nextDueDate,
      nextAmount: this.amount(l.nextAmount),
      expectedEndDate: l.expectedEndDate,
      overdueCount: l.overdueCount,
      overdueAmount: this.amount(l.overdueAmount),
    });
    return {
      totals: model.totals.map(t => ({
        currency: this.currency(t.currencyId, codes),
        borrowed: this.amount(t.borrowed),
        lent: this.amount(t.lent),
        monthlyCommitted: this.amount(t.monthlyCommitted),
      })),
      borrowed: model.borrowed.map(loan),
      lent: model.lent.map(loan),
    };
  };

  public static financialHealth = (model: FinancialHealthModel, codes: CurrencyCodes) => ({
    currency: this.currency(model.currencyId, codes),
    source: model.source,
    indicators: {
      cushionMonths: { value: model.cushionMonths.value, status: model.cushionMonths.status },
      savingsRatePercentage: { value: model.savingsRate.value, status: model.savingsRate.status },
      debtRatePercentage: { value: model.debtRate.value, status: model.debtRate.status },
    },
    inputs: {
      liquidImmediate: this.amount(model.liquidImmediate),
      monthlyNetIncome: this.amountOrNull(model.monthlyNetIncome),
      monthlyEssentialExpense: this.amountOrNull(model.monthlyEssentialExpense),
      monthlySavingsContributions: this.amount(model.monthlySavingsContributions),
      monthlyLoanInstallments: this.amount(model.monthlyLoanInstallments),
      monthlyNetConsumption: this.amountOrNull(model.monthlyNetConsumption),
    },
    thresholds: model.thresholds,
    importedMonths: model.importedMonths,
    missingImportedMonths: model.missingImportedMonths,
  });

  private static currency = (currencyId: number, codes: CurrencyCodes): string => codes.get(currencyId) ?? `currency_${currencyId}`;

  // Supabase devuelve los numeric como texto
  private static amount = (value: number | string): number => Number(value);

  private static amountOrNull = (value: number | string | null): number | null => (value === null || value === undefined ? null : Number(value));

  private static toRecord = (entries: [string, number | string][]): Record<string, number> =>
    Object.fromEntries(entries.map(([key, value]) => [key, Number(value)]));
}
