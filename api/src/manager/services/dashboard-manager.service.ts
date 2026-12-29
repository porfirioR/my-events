import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  ACCOUNT_TOKENS,
  ASSET_TOKENS,
  DASHBOARD_TOKENS,
  FINANCIAL_INSTITUTION_TOKENS,
  IMPORT_TOKENS,
  LOAN_TOKENS,
  SAVINGS_TOKENS,
} from '../../utility/constants/injection-tokens.const';
import { IDashboardAccessService } from '../../access/contract/dashboard';
import { IAccountAccessService, IAccountBalanceSnapshotAccessService, AccountBalanceSnapshotAccessModel } from '../../access/contract/accounts';
import { ISavingsDepositAccessService, ISavingsGoalAccessService, ISavingsInstallmentAccessService, SavingsGoalAccessModel, SavingsInstallmentAccessModel } from '../../access/contract/savings';
import { IUserFinancialSettingsAccessService, UpsertUserFinancialSettingsAccessRequest, UserFinancialSettingsAccessModel } from '../../access/contract/financial-settings';
import { ILoanAccessService, ILoanInstallmentAccessService, LoanAccessModel } from '../../access/contract/loans';
import { IFinancialInstitutionAccessService } from '../../access/contract/financial-institutions';
import { IAssetAccessService } from '../../access/contract/assets';
import {
  IImportedMovementAccessService,
  IMyMoneyCategoryMappingAccessService,
  IMyMoneyDescriptionRuleAccessService,
  ImportedMovementAccessModel,
  MyMoneyCategoryMappingAccessModel,
  MyMoneyDescriptionRuleAccessModel,
} from '../../access/contract/mymoney';
import {
  AssetValueHelper,
  CashFlowForecastHelper,
  DebtsOverviewHelper,
  FinancialHealthHelper,
  FrozenFundsHelper,
  MaturityCalendarHelper,
  MyMoneyCashflowHelper,
  NetWorthCalculatorHelper,
  NetWorthHistoryHelper,
} from '../../utility/helpers';
import { CashFlowEventType, LoanDirection, MaturityEventType, NetWorthLiquidity, ProgressionType } from '../../utility/enums';
import { CashflowCategory, CashflowMonth, CashflowMovement, CashflowRule } from '../../utility/helpers/mymoney-cashflow.helper';
import { DashboardSummaryModel } from '../models/dashboard/dashboard-summary.model';
import { NetWorthCurrencyModel, NetWorthFrozenItemModel, NetWorthInstitutionModel, NetWorthItemModel, NetWorthSummaryModel } from '../models/dashboard/net-worth-summary.model';
import { NetWorthHistoryCurrencyModel, NetWorthHistoryModel, NetWorthHistoryPointModel } from '../models/dashboard/net-worth-history.model';
import { MaturityCalendarModel, MaturityEventModel, MaturityMonthModel } from '../models/dashboard/maturity-calendar.model';
import { DebtsLoanModel, DebtsOverviewModel } from '../models/dashboard/debts-overview.model';
import { FinancialHealthModel, FinancialSettingsModel, HealthIndicatorModel, HealthThresholdsModel } from '../models/dashboard/financial-health.model';
import { UpsertFinancialSettingsRequest } from '../models/dashboard/upsert-financial-settings-request';
import { SavingsOverviewGoalModel, SavingsOverviewInstallmentModel, SavingsOverviewModel, SavingsOverviewTotalModel } from '../models/dashboard/savings-overview.model';
import { AccountOverviewModel, AccountsOverviewModel, AccountsOverviewTotalModel } from '../models/dashboard/accounts-overview.model';
import { MonthlyCashflowCategoryModel, MonthlyCashflowModel, MonthlyCashflowTotalsModel } from '../models/dashboard/monthly-cashflow.model';
import { CashFlowDataSource, CashFlowEventModel, CashFlowForecastModel, CashFlowMonthModel } from '../models/dashboard/cash-flow-forecast.model';

// Meses del gráfico de evolución del patrimonio (#229): por defecto 12, como máximo 36
const NET_WORTH_HISTORY_DEFAULT_MONTHS = 12;
const NET_WORTH_HISTORY_MAX_MONTHS = 36;

// Meses que muestra el calendario de vencimientos (desde el actual)
const MATURITY_CALENDAR_MONTHS = 12;

// Los indicadores de salud solo miran guaraníes por ahora (#228)
const HEALTH_CURRENCY_ID = 4;
const DEFAULT_THRESHOLDS = new HealthThresholdsModel(6, 3, 20, 10, 30, 40);
// Estados que no comprometen cuotas: ahorro cancelado (4) o ya cobrado (5)
const SAVINGS_STATUSES_CLOSED = [4, 5];
// Meses completos que se promedian con los datos de MyMoney (#234)
const HEALTH_IMPORTED_MONTHS = 6;
// Conector de Claude (#300): estados de savingsstatus con plata (como el patrimonio), estados de cuota
// y cuántas categorías de consumo devuelve el resumen del mes
const SAVINGS_STATUSES_WITH_MONEY = [1, 2, 3];
const INSTALLMENT_PENDING = 1;
const INSTALLMENT_PAID = 2;
const INSTALLMENT_SKIPPED = 3;
const MONTHLY_TOP_CATEGORIES = 10;
// Proyección de lo disponible (#307): 12 meses por defecto, hasta 24
const FORECAST_DEFAULT_MONTHS = 12;
const FORECAST_MAX_MONTHS = 24;
// Préstamos en curso (Active, Paused)
const LOAN_STATUSES_ACTIVE = [1, 3];
// Idiomas del resumen mensual por email (#263)
const SUMMARY_LANGUAGES = ['es', 'en'];

@Injectable()
export class DashboardManagerService {
  constructor(
    @Inject(DASHBOARD_TOKENS.ACCESS_SERVICE)
    private readonly dashboardAccessService: IDashboardAccessService,

    @Inject(ACCOUNT_TOKENS.ACCOUNT_ACCESS_SERVICE)
    private readonly accountAccessService: IAccountAccessService,

    @Inject(ACCOUNT_TOKENS.BALANCE_SNAPSHOT_ACCESS_SERVICE)
    private readonly balanceSnapshotAccessService: IAccountBalanceSnapshotAccessService,

    @Inject(SAVINGS_TOKENS.GOAL_ACCESS_SERVICE)
    private readonly savingsGoalAccessService: ISavingsGoalAccessService,

    @Inject(SAVINGS_TOKENS.INSTALLMENT_ACCESS_SERVICE)
    private readonly savingsInstallmentAccessService: ISavingsInstallmentAccessService,

    @Inject(SAVINGS_TOKENS.DEPOSIT_ACCESS_SERVICE)
    private readonly savingsDepositAccessService: ISavingsDepositAccessService,

    @Inject(DASHBOARD_TOKENS.FINANCIAL_SETTINGS_ACCESS_SERVICE)
    private readonly financialSettingsAccessService: IUserFinancialSettingsAccessService,

    @Inject(IMPORT_TOKENS.IMPORTED_MOVEMENT_ACCESS_SERVICE)
    private readonly importedMovementAccessService: IImportedMovementAccessService,

    @Inject(IMPORT_TOKENS.CATEGORY_MAPPING_ACCESS_SERVICE)
    private readonly categoryMappingAccessService: IMyMoneyCategoryMappingAccessService,

    @Inject(IMPORT_TOKENS.DESCRIPTION_RULE_ACCESS_SERVICE)
    private readonly descriptionRuleAccessService: IMyMoneyDescriptionRuleAccessService,

    @Inject(LOAN_TOKENS.LOAN_ACCESS_SERVICE)
    private readonly loanAccessService: ILoanAccessService,

    @Inject(LOAN_TOKENS.INSTALLMENT_ACCESS_SERVICE)
    private readonly loanInstallmentAccessService: ILoanInstallmentAccessService,

    @Inject(FINANCIAL_INSTITUTION_TOKENS.ACCESS_SERVICE)
    private readonly financialInstitutionAccessService: IFinancialInstitutionAccessService,

    @Inject(ASSET_TOKENS.ACCESS_SERVICE)
    private readonly assetAccessService: IAssetAccessService,
  ) {}

  public getSummary = async (userId: number): Promise<DashboardSummaryModel> => {
    const data = await this.dashboardAccessService.getSummary(userId);
    return new DashboardSummaryModel(
      data.collaborators,
      data.transactions,
      data.savingsGoals,
      data.travels,
      data.loans,
      data.accounts,
    );
  };

  // Patrimonio a partir de saldos: último snapshot de cada cuenta activa + ahorros + préstamos pendientes
  // + bienes con su valor de today (#308; sin today, el día UTC del servidor)
  public getNetWorth = async (userId: number, today?: string): Promise<NetWorthSummaryModel> => {
    const date = today ?? new Date().toISOString().slice(0, 10);
    const [accounts, savingsGoals, loans, institutions, assets] = await Promise.all([
      this.accountAccessService.getAll(userId),
      this.savingsGoalAccessService.getAll(userId),
      this.loanAccessService.getAll(userId),
      this.financialInstitutionAccessService.getAll(userId),
      this.assetAccessService.getAll(userId),
    ]);

    const activeAccounts = accounts.filter(a => a.isActive);
    const snapshots = await this.balanceSnapshotAccessService.getByAccountIds(activeAccounts.map(a => a.id), null, null);
    const latestByAccount = this.getLatestByAccount(snapshots);
    const accountsWithBalance = activeAccounts.filter(a => latestByAccount.has(a.id));

    const currencies = NetWorthCalculatorHelper.calculate({
      accounts: accountsWithBalance.map(a => ({
        id: a.id,
        name: a.name,
        institutionId: a.institutionId,
        currencyId: a.currencyId,
        balance: latestByAccount.get(a.id).balance,
        frozenSince: FrozenFundsHelper.isFrozenAt(a.frozenSince, date) ? a.frozenSince : null,
      })),
      savings: savingsGoals.map(g => ({
        id: g.id,
        name: g.name,
        institutionId: g.institutionId,
        currencyId: g.currencyId,
        progressionTypeId: g.progressionTypeId,
        statusId: g.statusId,
        currentAmount: g.currentAmount,
        expectedEndDate: this.toDateKey(g.expectedEndDate),
        payoutDate: this.toDateKey(g.payoutDate),
        frozenSince: FrozenFundsHelper.isFrozenAt(g.frozenSince, date) ? g.frozenSince : null,
      })),
      // En préstamos la entidad es loanEntityId (la columna no se renombró al generalizar a entidades financieras)
      loans: loans.map(l => ({
        id: l.id,
        name: l.name,
        institutionId: l.loanEntityId,
        currencyId: l.currencyId,
        direction: l.direction,
        statusId: l.statusId,
        currentBalance: l.currentBalance,
        expectedEndDate: this.toDateKey(l.expectedEndDate),
      })),
      assets: assets.flatMap(a => {
        const value = AssetValueHelper.valueAt(a, date);
        return value === null ? [] : [{ id: a.id, name: a.name, currencyId: a.currencyId, value }];
      }),
    });

    const institutionNames = new Map(institutions.map(i => [i.id, i.name]));
    const lastSnapshotDate = [...latestByAccount.values()]
      .map(s => s.snapshotDate)
      .sort()
      .at(-1) ?? null;

    return new NetWorthSummaryModel(
      currencies.map(c => new NetWorthCurrencyModel(
        c.currencyId,
        c.total,
        c.assets,
        c.liabilities,
        c.byInstitution.map(i => new NetWorthInstitutionModel(
          i.institutionId,
          i.institutionId === null ? null : institutionNames.get(i.institutionId) ?? null,
          i.assets,
          i.liabilities,
          i.total,
          i.byLiquidity,
          i.items.map(x => new NetWorthItemModel(x.type, x.sourceId, x.name, x.liquidity, x.amount, x.availableDate)),
        )),
        c.byLiquidity,
        c.byType,
        c.frozen,
        c.frozenItems.map(x => new NetWorthFrozenItemModel(
          x.type,
          x.sourceId,
          x.name,
          x.institutionId,
          x.institutionId === null ? null : institutionNames.get(x.institutionId) ?? null,
          x.amount,
          x.frozenSince,
        )),
      )),
      lastSnapshotDate,
      activeAccounts.length - accountsWithBalance.length,
    );
  };

  // Evolución del patrimonio mes a mes (#229): los últimos `months` meses hasta el de today, con los saldos de cada fecha.
  // Mismas cuentas que el patrimonio actual (las activas), así el último punto coincide con el dashboard
  public getNetWorthHistory = async (userId: number, today: string, months?: number): Promise<NetWorthHistoryModel> => {
    const count = Math.min(Math.max(Math.trunc(months ?? NET_WORTH_HISTORY_DEFAULT_MONTHS) || NET_WORTH_HISTORY_DEFAULT_MONTHS, 1), NET_WORTH_HISTORY_MAX_MONTHS);
    const [accounts, savingsGoals, loans, assets] = await Promise.all([
      this.accountAccessService.getAll(userId),
      this.savingsGoalAccessService.getAll(userId),
      this.loanAccessService.getAll(userId),
      this.assetAccessService.getAll(userId),
    ]);
    const activeAccounts = accounts.filter(a => a.isActive);
    const [snapshots, deposits, paidInstallments] = await Promise.all([
      this.balanceSnapshotAccessService.getByAccountIds(activeAccounts.map(a => a.id), null, null),
      this.savingsDepositAccessService.getBySavingsGoalIds(savingsGoals.map(g => g.id)),
      this.loanInstallmentAccessService.getPaidByLoanIds(loans.map(l => l.id)),
    ]);

    const currencies = NetWorthHistoryHelper.build({
      months: NetWorthHistoryHelper.lastMonths(today, count),
      today,
      accounts: activeAccounts.map(a => ({ id: a.id, name: a.name, institutionId: a.institutionId, currencyId: a.currencyId, frozenSince: a.frozenSince })),
      snapshots: snapshots.map(s => ({ accountId: s.accountId, snapshotDate: s.snapshotDate, balance: s.balance })),
      savings: savingsGoals.map(g => ({
        id: g.id,
        name: g.name,
        institutionId: g.institutionId,
        currencyId: g.currencyId,
        progressionTypeId: g.progressionTypeId,
        statusId: g.statusId,
        payoutDate: this.toDateKey(g.payoutDate),
        frozenSince: g.frozenSince,
      })),
      deposits: deposits.map(d => ({ savingsGoalId: d.savingsGoalId, date: this.toDateKey(d.depositDate), amount: d.amount, movementType: d.movementType })),
      // En préstamos la entidad es loanEntityId
      loans: loans.map(l => ({
        id: l.id,
        name: l.name,
        institutionId: l.loanEntityId,
        currencyId: l.currencyId,
        direction: l.direction,
        statusId: l.statusId,
        principalAmount: l.principalAmount,
        startDate: this.toDateKey(l.startDate),
      })),
      // Una cuota pagada sin fecha de pago cuenta desde su vencimiento
      paidInstallments: paidInstallments.map(i => ({
        loanId: i.loanId,
        paidDate: this.toDateKey(i.paidDate ?? i.dueDate) ?? '',
        principalAmount: i.principalAmount,
      })),
      assets: assets.map(a => ({ ...a })),
    });

    const firstBalanceMonth = snapshots.map(s => s.snapshotDate).sort()[0]?.slice(0, 7) ?? null;
    return new NetWorthHistoryModel(
      currencies.map(c => new NetWorthHistoryCurrencyModel(
        c.currencyId,
        c.points.map(p => new NetWorthHistoryPointModel(p.month, p.total, p.assets, p.liabilities, p.liquid)),
      )),
      firstBalanceMonth,
    );
  };

  // Lo que vence o se cobra en los próximos meses; today = YYYY-MM-DD del usuario
  public getMaturityCalendar = async (userId: number, today: string): Promise<MaturityCalendarModel> => {
    const [savingsGoals, loans, institutionNames] = await Promise.all([
      this.savingsGoalAccessService.getAll(userId),
      this.loanAccessService.getAll(userId),
      this.getInstitutionNames(userId),
    ]);
    const installments = await this.getPendingInstallments(loans);

    const calendar = MaturityCalendarHelper.build({
      // Lo retenido en una entidad intervenida (#316) no tiene fecha de cobro: no vence ni se cobra
      savings: savingsGoals.filter(g => !FrozenFundsHelper.isFrozenAt(g.frozenSince, today)).map(g => ({
        id: g.id,
        name: g.name,
        institutionId: g.institutionId,
        currencyId: g.currencyId,
        progressionTypeId: g.progressionTypeId,
        statusId: g.statusId,
        targetAmount: g.targetAmount,
        currentAmount: g.currentAmount,
        expectedEndDate: this.toDateKey(g.expectedEndDate),
        payoutDate: this.toDateKey(g.payoutDate),
        plannedDestination: g.plannedDestination,
      })),
      loans: loans.map(l => ({
        id: l.id,
        name: l.name,
        institutionId: l.loanEntityId,
        lenderCustomName: l.lenderCustomName,
        currencyId: l.currencyId,
        direction: l.direction,
        statusId: l.statusId,
        expectedEndDate: this.toDateKey(l.expectedEndDate),
        installmentAmount: l.actualInstallmentAmount,
      })),
      installments: installments.map(i => ({ loanId: i.loanId, dueDate: this.toDateKey(i.dueDate), totalAmount: i.totalAmount })),
    }, today, MATURITY_CALENDAR_MONTHS);

    const toModel = (e: typeof calendar.overdue[number]) => {
      const institutionName = e.institutionId === null ? null : institutionNames.get(e.institutionId) ?? null;
      return new MaturityEventModel(
        e.type, e.date, e.currencyId, e.amount, e.sourceId, e.name, e.institutionId, institutionName,
        e.lenderCustomName ?? institutionName, e.plannedDestination,
      );
    };
    return new MaturityCalendarModel(
      calendar.months.map(m => new MaturityMonthModel(m.month, m.totals, m.events.map(toModel))),
      calendar.overdue.map(toModel),
    );
  };

  // Lo que debo y lo que me deben, con cuotas restantes, próximo vencimiento y atrasos
  public getDebtsOverview = async (userId: number, today: string): Promise<DebtsOverviewModel> => {
    const [loans, institutionNames] = await Promise.all([
      this.loanAccessService.getAll(userId),
      this.getInstitutionNames(userId),
    ]);
    const installments = await this.getPendingInstallments(loans);

    const overview = DebtsOverviewHelper.build({
      loans: loans.map(l => ({
        id: l.id,
        name: l.name,
        institutionId: l.loanEntityId,
        lenderCustomName: l.lenderCustomName,
        currencyId: l.currencyId,
        direction: l.direction,
        statusId: l.statusId,
        currentBalance: l.currentBalance,
        expectedEndDate: this.toDateKey(l.expectedEndDate),
        installmentAmount: l.actualInstallmentAmount,
      })),
      installments: installments.map(i => ({ loanId: i.loanId, dueDate: this.toDateKey(i.dueDate), totalAmount: i.totalAmount })),
    }, today);

    const toModel = (l: typeof overview.borrowed[number]) => {
      const institutionName = institutionNames.get(l.institutionId) ?? null;
      return new DebtsLoanModel(
        l.loanId, l.name, l.institutionId, institutionName, l.lenderCustomName ?? institutionName, l.currencyId,
        l.currentBalance, l.remainingInstallments, l.nextDueDate, l.nextAmount, l.expectedEndDate, l.overdueCount, l.overdueAmount,
      );
    };
    return new DebtsOverviewModel(overview.borrowed.map(toModel), overview.lent.map(toModel), overview.totals);
  };

  // ==================== SALUD FINANCIERA (#228) ====================

  public getFinancialSettings = async (userId: number): Promise<FinancialSettingsModel> =>
    this.toSettingsModel(await this.financialSettingsAccessService.getByUserId(userId));

  public upsertFinancialSettings = async (request: UpsertFinancialSettingsRequest): Promise<FinancialSettingsModel> => {
    const amount = (value: number | null, name: string): number | null => {
      if (value === null) return null;
      if (!Number.isInteger(value) || value <= 0) throw new BadRequestException(`${name} must be a positive whole amount`);
      return value;
    };
    const threshold = (value: number, name: string): number => {
      if (!Number.isFinite(value) || value < 0 || value > 999) throw new BadRequestException(`Invalid ${name}`);
      return value;
    };
    const t = new HealthThresholdsModel(
      threshold(request.cushionGreenMonths, 'cushionGreenMonths'),
      threshold(request.cushionYellowMonths, 'cushionYellowMonths'),
      threshold(request.savingsGreenPercentage, 'savingsGreenPercentage'),
      threshold(request.savingsYellowPercentage, 'savingsYellowPercentage'),
      threshold(request.debtGreenPercentage, 'debtGreenPercentage'),
      threshold(request.debtYellowPercentage, 'debtYellowPercentage'),
    );
    if (t.cushionGreenMonths < t.cushionYellowMonths) throw new BadRequestException('Cushion green must be at least the yellow threshold');
    if (t.savingsGreenPercentage < t.savingsYellowPercentage) throw new BadRequestException('Savings green must be at least the yellow threshold');
    if (t.debtGreenPercentage > t.debtYellowPercentage) throw new BadRequestException('Debt green must be at most the yellow threshold');
    if (!SUMMARY_LANGUAGES.includes(request.language)) throw new BadRequestException('Invalid language');

    const saved = await this.financialSettingsAccessService.upsert(new UpsertUserFinancialSettingsAccessRequest(
      request.userId,
      HEALTH_CURRENCY_ID,
      amount(request.monthlyNetIncome, 'monthlyNetIncome'),
      amount(request.monthlyEssentialExpense, 'monthlyEssentialExpense'),
      t.cushionGreenMonths, t.cushionYellowMonths,
      t.savingsGreenPercentage, t.savingsYellowPercentage,
      t.debtGreenPercentage, t.debtYellowPercentage,
      request.monthlySummaryEmail,
      request.language,
    ));
    return this.toSettingsModel(saved);
  };

  /**
   * Meses de colchón, % de ahorro y % de cuotas del mes de today ('YYYY-MM-DD').
   * - Líquido inmediato: el mismo del patrimonio (cuentas + ahorros de retiro inmediato)
   * - Ingreso neto, gasto esencial y aportes a ahorros: promedio de los últimos 6 meses completos de
   *   MyMoney (#234); si falta algún mes, los parámetros manuales y las cuotas de ahorro del mes
   * - Cuotas: de préstamos recibidos que vencen en el mes, pagadas o no
   */
  public getFinancialHealth = async (userId: number, today: string): Promise<FinancialHealthModel> => {
    const { from, to } = FinancialHealthHelper.monthRange(today);
    const importedMonths = MyMoneyCashflowHelper.lastCompleteMonths(today, HEALTH_IMPORTED_MONTHS);
    // Con una semana de margen, para relacionar aportes con la transferencia que los pagó (ver el helper)
    const importedRange = MyMoneyCashflowHelper.range(importedMonths, 7);
    const [netWorth, settings, savingsGoals, loans, movements, mappings, rules] = await Promise.all([
      this.getNetWorth(userId, today),
      this.getFinancialSettings(userId),
      this.savingsGoalAccessService.getAll(userId),
      this.loanAccessService.getAll(userId),
      this.importedMovementAccessService.getBetween(userId, importedRange.from, importedRange.to),
      this.categoryMappingAccessService.getAll(userId),
      this.descriptionRuleAccessService.getAll(userId),
    ]);

    const liquidImmediate = Number(netWorth.currencies
      .find(c => c.currencyId === HEALTH_CURRENCY_ID)?.byLiquidity
      .find(l => l.liquidity === NetWorthLiquidity.Immediate)?.amount ?? 0);

    const goalIds = savingsGoals
      .filter(g => g.currencyId === HEALTH_CURRENCY_ID && !SAVINGS_STATUSES_CLOSED.includes(g.statusId))
      .map(g => g.id);
    const borrowedLoanIds = loans
      .filter(l => l.currencyId === HEALTH_CURRENCY_ID && l.direction !== LoanDirection.Lent)
      .map(l => l.id);
    const [savingsInstallments, loanInstallments] = await Promise.all([
      this.savingsInstallmentAccessService.getDueBetweenByGoalIds(goalIds, from, to),
      this.loanInstallmentAccessService.getDueBetweenByLoanIds(borrowedLoanIds, from, to),
    ]);
    const monthlyLoanInstallments = loanInstallments.reduce((sum, i) => sum + Number(i.totalAmount), 0);

    // Con MyMoney importado en todos los meses, ingreso, gasto esencial y aportes salen de ahí;
    // si falta algún mes se usan los parámetros manuales y las cuotas de ahorro del mes (#228)
    const inputs = this.toCashflowInputs(movements, mappings, rules);
    const cashflow = MyMoneyCashflowHelper.summarize(inputs.movements, inputs.categories, inputs.rules, importedMonths);
    const useImported = cashflow.complete;
    const monthlyNetIncome = useImported ? cashflow.monthlyNetIncome : settings.monthlyNetIncome;
    const monthlyEssentialExpense = useImported ? cashflow.monthlyEssentialExpense : settings.monthlyEssentialExpense;
    const monthlySavingsContributions = useImported
      ? cashflow.monthlySavingsContributions
      : savingsInstallments.reduce((sum, i) => sum + Number(i.amount), 0);

    const health = FinancialHealthHelper.calculate({
      liquidImmediate,
      monthlySavingsContributions,
      monthlyLoanInstallments,
      monthlyNetIncome,
      monthlyEssentialExpense,
      thresholds: settings.thresholds,
    });

    return new FinancialHealthModel(
      HEALTH_CURRENCY_ID,
      liquidImmediate,
      monthlySavingsContributions,
      monthlyLoanInstallments,
      monthlyNetIncome,
      monthlyEssentialExpense,
      new HealthIndicatorModel(health.cushionMonths.value, health.cushionMonths.status),
      new HealthIndicatorModel(health.savingsRate.value, health.savingsRate.status),
      new HealthIndicatorModel(health.debtRate.value, health.debtRate.status),
      settings.thresholds,
      useImported ? 'imported' : 'manual',
      importedMonths,
      cashflow.months.filter(m => m.movementCount === 0).map(m => m.month),
      movements.length > 0 ? cashflow.monthlyNetConsumption : null,
    );
  };

  // ==================== PROYECCIÓN DE LO DISPONIBLE (#307) ====================

  /**
   * Cuánto va a haber disponible cada mes, en guaraníes. Reusa los mismos datos que el dashboard:
   * - Saldo de partida: el "Disponible hoy" del patrimonio, a la fecha del último saldo cargado (o el 1 del mes)
   * - Ingreso y gasto: los promedios de los indicadores (MyMoney o parámetros manuales)
   * - Cuotas de préstamos que debo y de ahorros bloqueados, por vencimiento (pagadas o no desde la fecha de partida)
   * - Entradas: vencimientos de ahorros bloqueados, ruedas y cobros de préstamos otorgados del calendario
   */
  public getCashFlowForecast = async (userId: number, today: string, months?: number): Promise<CashFlowForecastModel> => {
    const count = Math.min(Math.max(Math.trunc(months ?? FORECAST_DEFAULT_MONTHS) || FORECAST_DEFAULT_MONTHS, 1), FORECAST_MAX_MONTHS);
    const [netWorth, health, calendar, savingsGoals, loans] = await Promise.all([
      this.getNetWorth(userId, today),
      this.getFinancialHealth(userId, today),
      this.getMaturityCalendar(userId, today),
      this.savingsGoalAccessService.getAll(userId),
      this.loanAccessService.getAll(userId),
    ]);

    const monthStart = `${today.slice(0, 7)}-01`;
    const balanceDate = netWorth.lastSnapshotDate;
    // Un saldo de este mes es el punto de partida; uno viejo no se sabe qué pasó después: se parte del 1 del mes
    const startDate = balanceDate !== null && balanceDate >= monthStart ? balanceDate : monthStart;
    const monthKeys = CashFlowForecastHelper.monthsFrom(startDate, count);
    const endDate = CashFlowForecastHelper.monthEnd(monthKeys[monthKeys.length - 1]);

    // Ahorros en guaraníes que todavía se pagan, y que la plata deja de estar disponible al aportarla
    const lockedGoals = savingsGoals.filter(g =>
      g.currencyId === HEALTH_CURRENCY_ID
      && !SAVINGS_STATUSES_CLOSED.includes(g.statusId)
      // Retenido (#316): no se le aporta ni se cobra
      && !FrozenFundsHelper.isFrozenAt(g.frozenSince, today)
      && NetWorthCalculatorHelper.getSavingsLiquidity(g.progressionTypeId) !== NetWorthLiquidity.Immediate);
    const borrowed = loans.filter(l =>
      l.currencyId === HEALTH_CURRENCY_ID && l.direction !== LoanDirection.Lent && LOAN_STATUSES_ACTIVE.includes(l.statusId));
    const [loanInstallments, savingsInstallments, pendingLoanInstallments] = await Promise.all([
      this.loanInstallmentAccessService.getDueBetweenByLoanIds(borrowed.map(l => l.id), startDate, endDate),
      this.savingsInstallmentAccessService.getDueBetweenByGoalIds(lockedGoals.map(g => g.id), startDate, endDate),
      this.loanInstallmentAccessService.getPendingByLoanIds(borrowed.map(l => l.id)),
    ]);

    const loanNames = new Map(borrowed.map(l => [l.id, l.name]));
    const goalNames = new Map(lockedGoals.map(g => [g.id, g.name]));
    // Un ahorro de retiro inmediato que "vence" ya está en el disponible: no entra de nuevo
    const lockedGoalIds = new Set(savingsGoals
      .filter(g => NetWorthCalculatorHelper.getSavingsLiquidity(g.progressionTypeId) !== NetWorthLiquidity.Immediate)
      .map(g => g.id));
    const inflowTypes: Partial<Record<MaturityEventType, CashFlowEventType>> = {
      [MaturityEventType.SavingsMaturity]: CashFlowEventType.SavingsMaturity,
      [MaturityEventType.RotatingPayout]: CashFlowEventType.RotatingPayout,
      [MaturityEventType.LentCollection]: CashFlowEventType.LentCollection,
    };

    const events = [
      ...loanInstallments.map(i => ({
        date: this.toDateKey(i.dueDate) ?? '', type: CashFlowEventType.LoanPayment, name: loanNames.get(i.loanId) ?? '', amount: Number(i.totalAmount),
      })),
      ...savingsInstallments.map(i => ({
        date: this.toDateKey(i.dueDate) ?? '', type: CashFlowEventType.SavingsContribution, name: goalNames.get(i.savingsGoalId) ?? '', amount: Number(i.amount),
      })),
      ...calendar.months.flatMap(m => m.events)
        .filter(e => e.currencyId === HEALTH_CURRENCY_ID && inflowTypes[e.type] !== undefined)
        .filter(e => e.type === MaturityEventType.LentCollection || lockedGoalIds.has(e.sourceId))
        .map(e => ({ date: e.date, type: inflowTypes[e.type]!, name: e.name, amount: Number(e.amount) })),
    ].filter(e => e.date !== '');

    const source: CashFlowDataSource = health.source === 'imported'
      ? 'imported'
      : health.monthlyNetIncome !== null || health.monthlyEssentialExpense !== null ? 'manual' : 'none';
    // Con MyMoney, todo el consumo (menos reintegros); a mano solo se conoce el gasto esencial
    const monthlySpending = source === 'imported' ? health.monthlyNetConsumption ?? health.monthlyEssentialExpense : health.monthlyEssentialExpense;
    const thresholds = health.thresholds;

    const forecast = CashFlowForecastHelper.build({
      months: monthKeys,
      startDate,
      openingBalance: health.liquidImmediate,
      monthlyIncome: health.monthlyNetIncome,
      monthlySpending,
      monthlyEssentialExpense: health.monthlyEssentialExpense,
      cushionGreenMonths: thresholds.cushionGreenMonths,
      cushionYellowMonths: thresholds.cushionYellowMonths,
      events,
    });

    const overdue = pendingLoanInstallments.filter(i => {
      const due = this.toDateKey(i.dueDate);
      return due !== null && due < startDate;
    });

    return new CashFlowForecastModel(
      HEALTH_CURRENCY_ID,
      source,
      startDate,
      balanceDate,
      balanceDate !== null && balanceDate < monthStart,
      health.liquidImmediate,
      health.monthlyNetIncome,
      monthlySpending,
      health.monthlyEssentialExpense,
      thresholds.cushionGreenMonths,
      thresholds.cushionYellowMonths,
      forecast.months.map(m => new CashFlowMonthModel(
        m.month, m.opening, m.income, m.spending, m.debtPayments, m.savingsContributions, m.inflows, m.closing, m.cushionMonths, m.status,
        m.events.map(e => new CashFlowEventModel(e.date, e.type, e.name, e.amount)),
      )),
      forecast.lowestMonth,
      forecast.lowestBalance,
      forecast.firstNegativeMonth,
      overdue.length,
      overdue.reduce((sum, i) => sum + Number(i.totalAmount), 0),
    );
  };

  // ==================== CONECTOR DE CLAUDE (#300) ====================

  // Todas las metas de ahorro con avance, cuotas, vencimiento y rendimiento. Las cuotas de todas las metas
  // se traen en una sola consulta.
  public getSavingsOverview = async (userId: number, today: string): Promise<SavingsOverviewModel> => {
    const [goals, institutionNames, accounts] = await Promise.all([
      this.savingsGoalAccessService.getAll(userId),
      this.getInstitutionNames(userId),
      this.accountAccessService.getAll(userId),
    ]);
    const installments = await this.savingsInstallmentAccessService.getByGoalIds(goals.map(g => g.id));
    const accountNames = new Map(accounts.map(a => [a.id, a.name]));
    const installmentsByGoal = new Map<number, SavingsInstallmentAccessModel[]>();
    installments.forEach(i => installmentsByGoal.set(i.savingsGoalId, [...(installmentsByGoal.get(i.savingsGoalId) ?? []), i]));

    const models = goals.map(goal => {
      const goalInstallments = (installmentsByGoal.get(goal.id) ?? []).filter(i => i.statusId !== INSTALLMENT_SKIPPED);
      const pending = goalInstallments
        .filter(i => i.statusId === INSTALLMENT_PENDING)
        .map(i => ({ dueDate: this.toDateKey(i.dueDate), amount: Number(i.amount) }))
        .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'));
      const overdue = pending.filter(i => i.dueDate !== null && i.dueDate < today);
      const currentAmount = Number(goal.currentAmount);
      const targetAmount = Number(goal.targetAmount);
      const estimatedYield = this.estimateSavingsYield(goal);
      const payoutAmount = goal.payoutAmount === null ? null : Number(goal.payoutAmount);

      return new SavingsOverviewGoalModel(
        goal.name,
        goal.progressionTypeId,
        goal.statusId,
        goal.institutionId ? institutionNames.get(goal.institutionId) ?? null : null,
        goal.currencyId,
        currentAmount,
        targetAmount,
        targetAmount > 0 ? Math.round((currentAmount / targetAmount) * 1000) / 10 : 0,
        this.toDateKey(goal.startDate),
        this.toDateKey(goal.expectedEndDate),
        goalInstallments.filter(i => i.statusId === INSTALLMENT_PAID).length,
        goalInstallments.length,
        pending[0] ? new SavingsOverviewInstallmentModel(pending[0].dueDate, pending[0].amount) : null,
        overdue.length,
        overdue.reduce((sum, i) => sum + i.amount, 0),
        goal.annualRatePercentage === null ? null : Number(goal.annualRatePercentage),
        estimatedYield,
        this.toDateKey(goal.payoutDate),
        payoutAmount,
        payoutAmount !== null ? payoutAmount - this.savedBeforePayout(goal) : null,
        goal.payoutAccountId ? accountNames.get(goal.payoutAccountId) ?? null : null,
        goal.plannedDestination,
      );
    });

    const totals = new Map<number, SavingsOverviewTotalModel>();
    models.filter(g => SAVINGS_STATUSES_WITH_MONEY.includes(g.statusId)).forEach(g => {
      const total = totals.get(g.currencyId);
      totals.set(g.currencyId, new SavingsOverviewTotalModel(g.currencyId, (total?.saved ?? 0) + g.currentAmount, (total?.target ?? 0) + g.targetAmount));
    });
    return new SavingsOverviewModel(models, [...totals.values()]);
  };

  // Cuentas activas con su último saldo y cuántos meses hace que no se actualiza
  public getAccountsOverview = async (userId: number, today: string): Promise<AccountsOverviewModel> => {
    const [accounts, institutionNames] = await Promise.all([this.accountAccessService.getAll(userId), this.getInstitutionNames(userId)]);
    const activeAccounts = accounts.filter(a => a.isActive);
    const snapshots = await this.balanceSnapshotAccessService.getByAccountIds(activeAccounts.map(a => a.id), null, null);
    const latestByAccount = this.getLatestByAccount(snapshots);
    const currentMonth = today.substring(0, 7);

    const models = activeAccounts.map(account => {
      const latest = latestByAccount.get(account.id);
      const balanceMonth = latest ? latest.snapshotDate.substring(0, 7) : null;
      return new AccountOverviewModel(
        account.name,
        account.type,
        institutionNames.get(account.institutionId) ?? null,
        account.currencyId,
        latest ? Number(latest.balance) : null,
        balanceMonth,
        balanceMonth ? Math.max(0, this.monthsBetween(balanceMonth, currentMonth)) : null,
      );
    });

    const totals = new Map<number, number>();
    models.filter(a => a.balance !== null).forEach(a => totals.set(a.currencyId, (totals.get(a.currencyId) ?? 0) + a.balance!));
    return new AccountsOverviewModel(
      currentMonth,
      models,
      [...totals.entries()].map(([currencyId, balance]) => new AccountsOverviewTotalModel(currencyId, balance)),
    );
  };

  // Resumen de un mes con lo importado de MyMoney. Sin month: el último mes terminado con movimientos
  // importados. Compara con el mes anterior y con el promedio de hasta 6 meses previos con datos.
  public getMonthlyCashflow = async (userId: number, today: string, month?: string): Promise<MonthlyCashflowModel> => {
    const currentMonth = today.substring(0, 7);
    const lastImportedDate = await this.importedMovementAccessService.getLatestDate(userId, today);
    const lastImportedMonth = lastImportedDate?.substring(0, 7) ?? null;
    const target = month
      ?? (lastImportedMonth && lastImportedMonth < currentMonth ? lastImportedMonth : this.shiftMonthKey(currentMonth, -1));

    const previousMonths = MyMoneyCashflowHelper.lastCompleteMonths(`${target}-01`, HEALTH_IMPORTED_MONTHS);
    const months = [...previousMonths, target];
    // Con una semana de margen, como los indicadores, para detectar la plata que solo cambia de lugar
    const range = MyMoneyCashflowHelper.range(months, 7);
    const [movements, mappings, rules] = await Promise.all([
      this.importedMovementAccessService.getBetween(userId, range.from, range.to),
      this.categoryMappingAccessService.getAll(userId),
      this.descriptionRuleAccessService.getAll(userId),
    ]);

    const inputs = this.toCashflowInputs(movements, mappings, rules);
    const summary = MyMoneyCashflowHelper.summarize(inputs.movements, inputs.categories, inputs.rules, months);
    const detail = MyMoneyCashflowHelper.monthDetail(inputs.movements, inputs.categories, target);
    const current = summary.months[summary.months.length - 1];
    const previous = summary.months[summary.months.length - 2];
    const averageSource = summary.months.slice(0, -1).filter(m => m.movementCount > 0);

    const mappingById = new Map(mappings.map(m => [m.categoryExternalId, m]));
    const topCategories = detail.consumptionByCategory.slice(0, MONTHLY_TOP_CATEGORIES).map(c => {
      const mapping = mappingById.get(c.categoryExternalId);
      return new MonthlyCashflowCategoryModel(
        mapping?.categoryName ?? 'Sin categoría',
        c.amount,
        mapping?.isEssential ?? false,
        current.consumption > 0 ? Math.round((c.amount / current.consumption) * 1000) / 10 : 0,
      );
    });

    return new MonthlyCashflowModel(
      target,
      HEALTH_CURRENCY_ID,
      MyMoneyCashflowHelper.isMonthFullyImported(movements.map(m => m.date), target, today),
      lastImportedDate,
      current.movementCount,
      this.toCashflowTotals(current),
      current.consumption - current.essentialExpense,
      current.movedSavings,
      Math.max(0, detail.transfersOut - current.savingsContributions - current.movedSavings),
      topCategories,
      previous.month,
      previous.movementCount > 0 ? this.toCashflowTotals(previous) : null,
      averageSource.map(m => m.month),
      averageSource.length > 0 ? this.averageCashflowTotals(averageSource) : null,
    );
  };

  // Intereses esperados como en el detalle del ahorro del SPA: programado = meta − cuota × cuotas;
  // plazo fijo y CDA = meta − capital.
  private estimateSavingsYield = (goal: SavingsGoalAccessModel): number | null => {
    const base = goal.baseAmount === null ? null : Number(goal.baseAmount);
    const count = goal.numberOfInstallments;
    if (!base || !goal.annualRatePercentage) return null;
    if (goal.progressionTypeId === ProgressionType.Scheduled && count) return Number(goal.targetAmount) - base * count;
    if (this.isLumpSum(goal)) return Number(goal.targetAmount) - base;
    return null;
  };

  // Lo ahorrado contra lo que se mide el cobro, como en el detalle del SPA: el capital en plazo fijo/CDA y lo
  // aportado de verdad en el resto. Un ahorro programado cobrado antes de tiempo no llegó a la meta (#305).
  private savedBeforePayout = (goal: SavingsGoalAccessModel): number =>
    this.isLumpSum(goal) && goal.baseAmount !== null ? Number(goal.baseAmount) : Number(goal.currentAmount);

  private isLumpSum = (goal: SavingsGoalAccessModel): boolean =>
    goal.progressionTypeId === ProgressionType.FixedDeposit || goal.progressionTypeId === ProgressionType.CDA;

  // Movimientos, mapeos y patrones de MyMoney en el formato del helper de flujo de caja (#234)
  private toCashflowInputs = (
    movements: ImportedMovementAccessModel[],
    mappings: MyMoneyCategoryMappingAccessModel[],
    rules: MyMoneyDescriptionRuleAccessModel[],
  ): { movements: CashflowMovement[]; categories: CashflowCategory[]; rules: CashflowRule[] } => ({
    movements: movements.map(m => ({ date: m.date, movementType: m.movementType, amount: m.amount, categoryExternalId: m.categoryExternalId, note: m.note })),
    categories: mappings.map(m => ({
      categoryExternalId: m.categoryExternalId,
      kind: m.kind,
      isEssential: m.isEssential,
      isExtraordinary: m.isExtraordinary,
      savingsGoalId: m.target.savingsGoalId,
    })),
    rules: rules.map(r => ({ pattern: r.pattern, savingsGoalId: r.target.savingsGoalId })),
  });

  private toCashflowTotals = (month: CashflowMonth): MonthlyCashflowTotalsModel =>
    new MonthlyCashflowTotalsModel(
      month.income, month.extraordinaryIncome, month.consumption, month.refunds, month.netConsumption, month.essentialExpense, month.savingsContributions,
    );

  private averageCashflowTotals = (months: CashflowMonth[]): MonthlyCashflowTotalsModel => {
    const average = (pick: (m: CashflowMonth) => number) => Math.round(months.reduce((sum, m) => sum + pick(m), 0) / months.length);
    return new MonthlyCashflowTotalsModel(
      average(m => m.income), average(m => m.extraordinaryIncome), average(m => m.consumption), average(m => m.refunds),
      average(m => m.netConsumption), average(m => m.essentialExpense), average(m => m.savingsContributions),
    );
  };

  // 'YYYY-MM' ± meses
  private shiftMonthKey = (month: string, delta: number): string => {
    const [year, monthNumber] = month.split('-').map(Number);
    const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  };

  private monthsBetween = (from: string, to: string): number => {
    const [fromYear, fromMonth] = from.split('-').map(Number);
    const [toYear, toMonth] = to.split('-').map(Number);
    return (toYear - fromYear) * 12 + (toMonth - fromMonth);
  };

  private toSettingsModel = (s: UserFinancialSettingsAccessModel | null): FinancialSettingsModel =>
    s === null
      ? new FinancialSettingsModel(HEALTH_CURRENCY_ID, null, null, DEFAULT_THRESHOLDS, true, 'es')
      : new FinancialSettingsModel(
        s.currencyId,
        s.monthlyNetIncome,
        s.monthlyEssentialExpense,
        new HealthThresholdsModel(
          s.cushionGreenMonths, s.cushionYellowMonths,
          s.savingsGreenPercentage, s.savingsYellowPercentage,
          s.debtGreenPercentage, s.debtYellowPercentage,
        ),
        s.monthlySummaryEmail,
        s.language,
      );

  // Solo de préstamos en curso: los saldados o cancelados no tienen cuotas que mirar
  private getPendingInstallments = (loans: LoanAccessModel[]) =>
    this.loanInstallmentAccessService.getPendingByLoanIds(loans.filter(l => l.statusId === 1 || l.statusId === 3).map(l => l.id));

  private getInstitutionNames = async (userId: number): Promise<Map<number, string>> => {
    const institutions = await this.financialInstitutionAccessService.getAll(userId);
    return new Map(institutions.map(i => [i.id, i.name]));
  };

  // Date de la base (medianoche UTC) a YYYY-MM-DD
  private toDateKey = (date: Date | null): string | null => (date ? new Date(date).toISOString().slice(0, 10) : null);

  private getLatestByAccount = (snapshots: AccountBalanceSnapshotAccessModel[]): Map<number, AccountBalanceSnapshotAccessModel> => {
    const latest = new Map<number, AccountBalanceSnapshotAccessModel>();
    snapshots.forEach(snapshot => {
      const current = latest.get(snapshot.accountId);
      if (!current || snapshot.snapshotDate > current.snapshotDate) latest.set(snapshot.accountId, snapshot);
    });
    return latest;
  };
}
