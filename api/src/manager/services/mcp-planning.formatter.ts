import { AssetType, AssetValuationMethod, CashFlowEventType, MaturityEventType } from '../../utility/enums';
import { YearInReviewResult } from '../../utility/helpers/year-in-review.helper';
import { CashFlowForecastModel } from '../models/dashboard/cash-flow-forecast.model';
import { AssetModel } from '../models/assets';
import { BudgetSummaryModel } from '../models/budgets';
import { PayoffPlanModel, PayoffPlanStrategyModel } from '../models/loans';
import { RecurringExpenseModel, RecurringExpensesSummaryModel } from '../models/recurring-expenses';
import { WeeklyRemindersData } from './weekly-reminders-manager.service';
import { CurrencyCodes } from './mcp-dashboard.formatter';

// Conector de Claude, fase 7 (#314): proyección, bienes, presupuesto, plan de deudas, gastos recurrentes, avisos
// y resumen del año. Igual que McpDashboardFormatter: sin ids internos, moneda ISO y enums como texto.

const CASH_FLOW_EVENT_NAMES: Record<CashFlowEventType, string> = {
  [CashFlowEventType.LoanPayment]: 'loan_payment',
  [CashFlowEventType.SavingsContribution]: 'savings_contribution',
  [CashFlowEventType.SavingsMaturity]: 'savings_maturity',
  [CashFlowEventType.RotatingPayout]: 'rotating_payout',
  [CashFlowEventType.LentCollection]: 'lent_collection',
};

const ASSET_TYPE_NAMES: Record<AssetType, string> = {
  [AssetType.Vehicle]: 'vehicle',
  [AssetType.RealEstate]: 'real_estate',
  [AssetType.Other]: 'other',
};

const VALUATION_NAMES: Record<AssetValuationMethod, string> = {
  [AssetValuationMethod.Manual]: 'manual',
  [AssetValuationMethod.Depreciation]: 'depreciation',
};

const MATURITY_TYPE_NAMES: Partial<Record<MaturityEventType, string>> = {
  [MaturityEventType.SavingsMaturity]: 'savings_maturity',
  [MaturityEventType.RotatingPayout]: 'rotating_payout',
};

// Meses del plan de deudas que se detallan (el resto se resume en payoffOrder)
const PAYOFF_SCHEDULE_MONTHS = 6;

const currency = (currencyId: number, codes: CurrencyCodes): string => codes.get(currencyId) ?? `currency_${currencyId}`;

// Supabase devuelve los numeric como texto
const amount = (value: number | string): number => Number(value);

const amountOrNull = (value: number | string | null): number | null => (value === null || value === undefined ? null : Number(value));

export class McpPlanningFormatter {
  public static cashFlowForecast = (model: CashFlowForecastModel, codes: CurrencyCodes) => ({
    currency: currency(model.currencyId, codes),
    source: model.source,
    startDate: model.startDate,
    balanceDate: model.balanceDate,
    staleBalances: model.staleBalances,
    openingBalance: amount(model.openingBalance),
    monthlyIncome: amountOrNull(model.monthlyIncome),
    monthlySpending: amountOrNull(model.monthlySpending),
    monthlyEssentialExpense: amountOrNull(model.monthlyEssentialExpense),
    cushionThresholds: { goodMonths: model.cushionGreenMonths, warningMonths: model.cushionYellowMonths },
    lowest: model.lowestMonth ? { month: model.lowestMonth, balance: amountOrNull(model.lowestBalance) } : null,
    firstNegativeMonth: model.firstNegativeMonth,
    overdueDebt: { count: model.overdueDebtCount, amount: amount(model.overdueDebtAmount) },
    months: model.months.map(m => ({
      month: m.month,
      opening: amount(m.opening),
      income: amount(m.income),
      spending: amount(m.spending),
      debtPayments: amount(m.debtPayments),
      savingsContributions: amount(m.savingsContributions),
      inflows: amount(m.inflows),
      closing: amount(m.closing),
      cushionMonths: m.cushionMonths,
      status: m.status,
      events: m.events.map(e => ({ date: e.date, type: CASH_FLOW_EVENT_NAMES[e.type] ?? String(e.type), name: e.name, amount: amount(e.amount) })),
    })),
  });

  // Los vendidos van aparte y no suman: su valor de hoy es 0
  public static assets = (assets: AssetModel[], codes: CurrencyCodes) => {
    const owned = assets.filter(a => !a.soldDate);
    const totals = new Map<number, { value: number; purchasePrice: number }>();
    owned.forEach(a => {
      const total = totals.get(a.currencyId) ?? { value: 0, purchasePrice: 0 };
      totals.set(a.currencyId, { value: total.value + amount(a.value), purchasePrice: total.purchasePrice + amount(a.purchasePrice) });
    });
    const asset = (a: AssetModel) => ({
      name: a.name,
      type: ASSET_TYPE_NAMES[a.assetType as AssetType] ?? String(a.assetType),
      currency: currency(a.currencyId, codes),
      purchaseDate: a.purchaseDate,
      purchasePrice: amount(a.purchasePrice),
      valuation: VALUATION_NAMES[a.valuationMethod as AssetValuationMethod] ?? String(a.valuationMethod),
      annualDepreciationPercentage: a.annualDepreciationPercentage,
      value: amount(a.value),
      valueChange: amount(a.valueChange),
      notes: a.notes,
    });
    return {
      totals: [...totals.entries()].map(([currencyId, t]) => ({ currency: currency(currencyId, codes), value: t.value, purchasePrice: t.purchasePrice })),
      assets: owned.map(asset),
      sold: assets.filter(a => a.soldDate).map(a => ({ ...asset(a), soldDate: a.soldDate, salePrice: amountOrNull(a.salePrice) })),
    };
  };

  // Solo las categorías con tope o con gasto: el resto no aporta nada
  public static budgets = (model: BudgetSummaryModel, codes: CurrencyCodes) => ({
    month: model.month,
    currency: currency(model.currencyId, codes),
    state: model.state,
    lastImportedDate: model.lastImportedDate,
    monthProgressPercentage: model.monthProgress,
    totals: {
      budget: amount(model.totalBudget),
      spentInBudgetedCategories: amount(model.budgetedSpent),
      spentWithoutBudget: amount(model.unbudgetedSpent),
      totalSpent: amount(model.totalSpent),
      refunds: amount(model.refunds),
    },
    overBudgetCount: model.overBudgetCount,
    status: model.status,
    categories: model.categories
      .filter(c => c.amount !== null || amount(c.spent) > 0)
      .map(c => ({
        name: c.name,
        isEssential: c.isEssential,
        budget: amountOrNull(c.amount),
        budgetSource: c.origin,
        spent: amount(c.spent),
        remaining: amountOrNull(c.remaining),
        usedPercentage: c.percentage,
        status: c.status,
        suggestedBudget: amountOrNull(c.suggestion),
      })),
  });

  public static debtPayoffPlan = (model: PayoffPlanModel, codes: CurrencyCodes) => {
    const names = new Map([...model.loans, ...model.excluded].map(l => [l.loanId, l.name]));
    const strategy = (s: PayoffPlanStrategyModel) => ({
      strategy: s.strategy,
      debtFreeMonth: s.debtFreeMonth,
      months: s.months,
      totalInterest: amount(s.totalInterest),
      totalPaid: amount(s.totalPaid),
      interestSaved: amount(s.interestSaved),
      monthsSaved: s.monthsSaved,
      extraFromMonth: s.extraFromMonth,
      payoffOrder: [...s.loans]
        .sort((a, b) => a.payoffMonth.localeCompare(b.payoffMonth))
        .map(l => ({ name: l.name, payoffMonth: l.payoffMonth, interest: amount(l.interest) })),
      nextMonths: s.schedule.slice(0, PAYOFF_SCHEDULE_MONTHS).map(m => ({
        month: m.month,
        total: amount(m.total),
        payments: m.payments.map(p => ({ loan: names.get(p.loanId) ?? '', amount: amount(p.amount), paidOff: p.paidOff })),
      })),
    });
    return {
      currency: currency(model.currencyId, codes),
      currenciesWithDebt: model.currencyIds.map(id => currency(id, codes)),
      extra: amount(model.extra),
      loans: model.loans.map(l => ({
        name: l.name,
        balance: amount(l.balance),
        annualRatePercentage: l.annualRatePercentage,
        monthlyPayment: amount(l.monthlyPayment),
        lastDueMonth: l.lastDueMonth,
      })),
      // overdue = cuotas atrasadas; noSchedule = sin cronograma de cuotas: no se simulan
      excluded: model.excluded.map(l => ({
        name: l.name,
        reason: l.reason,
        balance: amount(l.balance),
        overdueCount: l.overdueCount,
        overdueAmount: amount(l.overdueAmount),
      })),
      strategies: model.strategies.map(strategy),
    };
  };

  // Los ignorados no se muestran: solo cuántos son
  public static recurringExpenses = (model: RecurringExpensesSummaryModel, codes: CurrencyCodes) => {
    const item = (r: RecurringExpenseModel) => ({
      name: r.name ?? (r.note || r.categoryName),
      category: r.categoryName,
      status: r.status,
      averageAmount: amount(r.averageAmount),
      lastAmount: amount(r.lastAmount),
      lastDate: r.lastDate,
      usualDay: r.usualDay,
      monthsSeen: r.monthsSeen.length,
      increase: r.increase ? { percentage: r.increase.percentage, previousAmount: amount(r.increase.previousAmount), previousMonth: r.increase.previousMonth } : null,
    });
    return {
      currency: currency(model.currencyId, codes),
      lastImportedDate: model.lastImportedDate,
      monthsAnalyzed: model.months,
      monthlyTotal: amount(model.monthlyTotal),
      confirmedTotal: amount(model.confirmedTotal),
      pendingReviewCount: model.pendingCount,
      monthlyIncome: amountOrNull(model.monthlyIncome),
      incomePercentage: model.incomePercentage,
      items: model.items.map(item),
      ignoredCount: model.ignored.length,
    };
  };

  // Sin las claves internas de sentreminders
  public static reminders = (data: WeeklyRemindersData, currencyId: number, codes: CurrencyCodes) => {
    const loan = (l: WeeklyRemindersData['installments'][number]) => ({
      name: l.name,
      counterpart: l.counterpartName,
      dueDate: l.dueDate,
      amount: amount(l.amount),
      overdueCount: l.overdueCount,
      overdueAmount: amount(l.overdueAmount),
    });
    const maturity = (m: WeeklyRemindersData['maturities'][number]) => ({
      date: m.date,
      type: MATURITY_TYPE_NAMES[m.type] ?? String(m.type),
      name: m.name,
      amount: amount(m.amount),
    });
    const isEmpty = !data.installments.length && !data.collections.length && !data.maturities.length
      && !data.overdueMaturities.length && !data.overBudget.length && !data.forecast && !data.staleBalances;
    return {
      from: data.from,
      to: data.to,
      currency: currency(currencyId, codes),
      isEmpty,
      installmentsToPay: data.installments.map(loan),
      collections: data.collections.map(loan),
      maturities: data.maturities.map(maturity),
      overdueMaturities: data.overdueMaturities.map(maturity),
      overBudget: data.overBudget.map(b => ({ category: b.name, spent: amount(b.spent), budget: amount(b.budget) })),
      forecastAlert: data.forecast ? { month: data.forecast.month, closing: amount(data.forecast.closing) } : null,
      staleBalances: data.staleBalances ? { lastUpdate: data.staleBalances.lastUpdate } : null,
    };
  };

  // El resumen ya viene sin ids: se agrega la moneda (todo en guaraníes, como la pantalla Tu año)
  public static yearInReview = (result: YearInReviewResult, currencyId: number, codes: CurrencyCodes) => ({
    currency: currency(currencyId, codes),
    ...result,
  });
}
