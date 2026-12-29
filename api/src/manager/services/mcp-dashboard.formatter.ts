import { AccountType, MaturityEventType, NetWorthItemType, NetWorthLiquidity, ProgressionType } from '../../utility/enums';
import { NetWorthSummaryModel } from '../models/dashboard/net-worth-summary.model';
import { NetWorthHistoryModel } from '../models/dashboard/net-worth-history.model';
import { MaturityCalendarModel, MaturityEventModel } from '../models/dashboard/maturity-calendar.model';
import { DebtsLoanModel, DebtsOverviewModel } from '../models/dashboard/debts-overview.model';
import { FinancialHealthModel } from '../models/dashboard/financial-health.model';
import { SavingsOverviewModel } from '../models/dashboard/savings-overview.model';
import { AccountsOverviewModel } from '../models/dashboard/accounts-overview.model';
import { MonthlyCashflowModel, MonthlyCashflowTotalsModel } from '../models/dashboard/monthly-cashflow.model';

// Conector de Claude (#235): pasa los modelos del dashboard a JSON compacto para las tools del MCP.
// Sin ids internos y con la moneda (código ISO) y los enums como texto, para que Claude los entienda sin contexto.

// Hora de Paraguay: el servidor está en UTC y a la noche ya sería mañana (igual que el today del SPA)
const USER_TIME_ZONE = 'America/Asuncion';

const LIQUIDITY_NAMES: Record<NetWorthLiquidity, string> = {
  [NetWorthLiquidity.Immediate]: 'immediate',
  [NetWorthLiquidity.Days]: 'days',
  [NetWorthLiquidity.Locked]: 'locked',
  [NetWorthLiquidity.Receivable]: 'receivable',
  [NetWorthLiquidity.Property]: 'property',
};

const ITEM_TYPE_NAMES: Record<NetWorthItemType, string> = {
  [NetWorthItemType.Account]: 'account',
  [NetWorthItemType.Savings]: 'savings',
  [NetWorthItemType.LentLoan]: 'lent_loan',
  [NetWorthItemType.BorrowedLoan]: 'borrowed_loan',
  [NetWorthItemType.Asset]: 'asset',
};

const MATURITY_TYPE_NAMES: Record<MaturityEventType, string> = {
  [MaturityEventType.SavingsMaturity]: 'savings_maturity',
  [MaturityEventType.RotatingPayout]: 'rotating_payout',
  [MaturityEventType.LentCollection]: 'lent_collection',
  [MaturityEventType.LoanEnd]: 'loan_end',
};

const SAVINGS_TYPE_NAMES: Record<ProgressionType, string> = {
  [ProgressionType.Fixed]: 'fixed_installments',
  [ProgressionType.Ascending]: 'ascending_installments',
  [ProgressionType.Descending]: 'descending_installments',
  [ProgressionType.Random]: 'random_installments',
  [ProgressionType.FreeForm]: 'free_form',
  [ProgressionType.Scheduled]: 'scheduled',
  [ProgressionType.FixedDeposit]: 'fixed_deposit',
  [ProgressionType.CDA]: 'cda',
  [ProgressionType.MutualFund]: 'mutual_fund',
  [ProgressionType.Rotating]: 'rotating',
};

// savingsstatus: Withdrawn (5) = ya cobrado
const SAVINGS_STATUS_NAMES: Record<number, string> = { 1: 'active', 2: 'completed', 3: 'paused', 4: 'cancelled', 5: 'withdrawn' };

export type SavingsStatusFilter = 'active' | 'completed' | 'all';

// active: en curso (activas y pausadas); completed: terminadas o cobradas; all: también las canceladas
const SAVINGS_STATUS_FILTERS: Record<SavingsStatusFilter, number[]> = {
  active: [1, 3],
  completed: [2, 5],
  all: [1, 2, 3, 4, 5],
};

const ACCOUNT_TYPE_NAMES: Record<AccountType, string> = {
  [AccountType.Checking]: 'checking',
  [AccountType.SavingsAccount]: 'savings_account',
  [AccountType.Cash]: 'cash',
};

// Saldos con colaboradores y de viajes activos, armados por McpManagerService (#300)
export interface SharedBalancesData {
  collaboratorsCurrencyId: number;
  collaborators: { name: string; userOwes: number; collaboratorOwes: number; netBalance: number }[];
  travels: {
    name: string;
    balances: {
      currencyId: number;
      yourBalance: number;
      settlements: { otherMemberName: string; amount: number; direction: 'owes' | 'receives' }[];
    }[];
  }[];
}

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
      // Retenido en una entidad intervenida (#316): no suma a total ni assets
      frozen: this.amount(c.frozen ?? 0),
      frozenItems: (c.frozenItems ?? []).map(x => ({
        type: ITEM_TYPE_NAMES[x.type] ?? String(x.type),
        name: x.name,
        institution: x.institutionName,
        amount: this.amount(x.amount),
        frozenSince: x.frozenSince,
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

  // ==================== #300 ====================

  public static savingsGoals = (model: SavingsOverviewModel, codes: CurrencyCodes, status: SavingsStatusFilter) => {
    const goals = model.goals.filter(g => SAVINGS_STATUS_FILTERS[status].includes(g.statusId));
    return {
      filter: status,
      totals: model.totals.map(t => ({ currency: this.currency(t.currencyId, codes), saved: this.amount(t.saved), target: this.amount(t.target) })),
      goals: goals.map(g => ({
        name: g.name,
        type: SAVINGS_TYPE_NAMES[g.progressionTypeId as ProgressionType] ?? String(g.progressionTypeId),
        status: SAVINGS_STATUS_NAMES[g.statusId] ?? String(g.statusId),
        institution: g.institutionName,
        currency: this.currency(g.currencyId, codes),
        saved: this.amount(g.currentAmount),
        target: this.amount(g.targetAmount),
        progressPercentage: g.progressPercentage,
        startDate: g.startDate,
        maturityDate: g.expectedEndDate,
        installments: g.totalInstallments > 0 ? {
          paid: g.paidInstallments,
          total: g.totalInstallments,
          next: g.nextInstallment ? { dueDate: g.nextInstallment.dueDate, amount: this.amount(g.nextInstallment.amount) } : null,
          overdueCount: g.overdueCount,
          overdueAmount: this.amount(g.overdueAmount),
        } : null,
        annualRatePercentage: g.annualRatePercentage,
        estimatedYield: this.amountOrNull(g.estimatedYield),
        payout: g.payoutDate || g.payoutAmount !== null ? {
          date: g.payoutDate,
          amount: this.amountOrNull(g.payoutAmount),
          actualYield: this.amountOrNull(g.actualYield),
          creditedTo: g.payoutAccountName,
        } : null,
        plannedDestination: g.plannedDestination,
      })),
    };
  };

  public static accounts = (model: AccountsOverviewModel, codes: CurrencyCodes) => ({
    currentMonth: model.currentMonth,
    // Cuentas cuyo saldo no es del mes actual (o nunca se cargó): Claude puede sugerir actualizarlas
    outdatedCount: model.accounts.filter(a => a.monthsSinceUpdate !== 0).length,
    totals: model.totals.map(t => ({ currency: this.currency(t.currencyId, codes), balance: this.amount(t.balance) })),
    accounts: model.accounts.map(a => ({
      name: a.name,
      type: ACCOUNT_TYPE_NAMES[a.type as AccountType] ?? String(a.type),
      institution: a.institutionName,
      currency: this.currency(a.currencyId, codes),
      balance: this.amountOrNull(a.balance),
      balanceMonth: a.balanceMonth,
      monthsSinceUpdate: a.monthsSinceUpdate,
    })),
  });

  public static monthlySummary = (model: MonthlyCashflowModel, codes: CurrencyCodes) => {
    const totals = (t: MonthlyCashflowTotalsModel) => ({
      income: this.amount(t.income),
      extraordinaryIncome: this.amount(t.extraordinaryIncome),
      consumption: this.amount(t.consumption),
      refunds: this.amount(t.refunds),
      netConsumption: this.amount(t.netConsumption),
      essentialExpense: this.amount(t.essentialExpense),
      savingsContributions: this.amount(t.savingsContributions),
    });
    return {
      month: model.month,
      currency: this.currency(model.currencyId, codes),
      isComplete: model.isComplete,
      lastImportedDate: model.lastImportedDate,
      movementCount: model.movementCount,
      totals: {
        ...totals(model.totals),
        nonEssentialExpense: this.amount(model.nonEssentialExpense),
        movedSavings: this.amount(model.movedSavings),
        otherTransfersOut: this.amount(model.otherTransfersOut),
      },
      topCategories: model.topCategories.map(c => ({
        name: c.name,
        amount: this.amount(c.amount),
        isEssential: c.isEssential,
        sharePercentage: c.sharePercentage,
      })),
      previousMonth: { month: model.previousMonth, totals: model.previous ? totals(model.previous) : null },
      average: { months: model.averageMonths, totals: model.average ? totals(model.average) : null },
    };
  };

  public static sharedBalances = (data: SharedBalancesData, codes: CurrencyCodes) => {
    const collaboratorCurrency = this.currency(data.collaboratorsCurrencyId, codes);
    return {
      collaborators: data.collaborators.map(c => ({
        name: c.name,
        currency: collaboratorCurrency,
        // owes_you = te debe; you_owe = le debés
        direction: c.netBalance > 0 ? 'owes_you' : 'you_owe',
        amount: Math.abs(this.amount(c.netBalance)),
        theyOweYou: this.amount(c.collaboratorOwes),
        youOweThem: this.amount(c.userOwes),
      })),
      travels: data.travels.map(t => ({
        name: t.name,
        balances: t.balances.map(b => ({
          currency: this.currency(b.currencyId, codes),
          // Positivo = te deben; negativo = debés
          yourBalance: this.amount(b.yourBalance),
          settlements: b.settlements.map(s => ({
            with: s.otherMemberName,
            direction: s.direction === 'receives' ? 'owes_you' : 'you_owe',
            amount: this.amount(s.amount),
          })),
        })),
      })),
    };
  };

  private static currency = (currencyId: number, codes: CurrencyCodes): string => codes.get(currencyId) ?? `currency_${currencyId}`;

  // Supabase devuelve los numeric como texto
  private static amount = (value: number | string): number => Number(value);

  private static amountOrNull = (value: number | string | null): number | null => (value === null || value === undefined ? null : Number(value));

  private static toRecord = (entries: [string, number | string][]): Record<string, number> =>
    Object.fromEntries(entries.map(([key, value]) => [key, Number(value)]));
}
