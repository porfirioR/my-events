import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserAccessService } from '../../access/data/services/user-access.service';
import { MailAccessService } from '../../access/mail';
import { ISavingsDepositAccessService, ISavingsGoalAccessService } from '../../access/contract/savings';
import { ILoanAccessService, ILoanInstallmentAccessService } from '../../access/contract/loans';
import {
  IImportedMovementAccessService,
  IMyMoneyCategoryMappingAccessService,
  IMyMoneyDescriptionRuleAccessService,
  MyMoneyCategoryMappingAccessModel,
} from '../../access/contract/mymoney';
import { ISentReminderAccessService } from '../../access/contract/reminders';
import { IMPORT_TOKENS, JOBS_TOKENS, LOAN_TOKENS, SAVINGS_TOKENS } from '../../utility/constants/injection-tokens.const';
import { SPA_URL } from '../../utility/constants';
import { LoanDirection } from '../../utility/enums';
import { SummaryHealth, SummaryLanguage } from '../../utility/helpers/monthly-summary.helper';
import { MyMoneyCashflowHelper } from '../../utility/helpers/mymoney-cashflow.helper';
import { YearInReviewHelper, YearInReviewInput, YearInReviewResult, YearSpendingMonth } from '../../utility/helpers/year-in-review.helper';
import { DashboardManagerService } from './dashboard-manager.service';
import { MonthlySummaryResultModel, MonthlySummaryRunModel } from '../models/jobs/monthly-summary-run.model';

// Como los indicadores y el resumen mensual, solo guaraníes por ahora
const REVIEW_CURRENCY_ID = 4;
// Préstamo terminado (loanstatus 2)
const LOAN_STATUS_COMPLETED = 2;
// La evolución del patrimonio llega hasta 36 meses atrás: el resumen se puede ver de los últimos 3 años
const REVIEW_MAX_YEARS_BACK = 2;
// Una semana de margen en los movimientos de MyMoney, como en los indicadores (plata que solo cambia de lugar)
const CASHFLOW_MARGIN_DAYS = 7;

// Resumen del año (#313): la pantalla "Tu año" y el email de principios de enero. Junta los datos con
// los mismos managers y helpers que las pantallas para que los montos coincidan con ellas.
@Injectable()
export class YearInReviewManagerService {
  private readonly logger = new Logger(YearInReviewManagerService.name);

  constructor(
    private readonly userAccessService: UserAccessService,
    private readonly mailAccessService: MailAccessService,
    private readonly configService: ConfigService,
    private readonly dashboardManagerService: DashboardManagerService,

    @Inject(SAVINGS_TOKENS.GOAL_ACCESS_SERVICE)
    private readonly savingsGoalAccessService: ISavingsGoalAccessService,

    @Inject(SAVINGS_TOKENS.DEPOSIT_ACCESS_SERVICE)
    private readonly savingsDepositAccessService: ISavingsDepositAccessService,

    @Inject(LOAN_TOKENS.LOAN_ACCESS_SERVICE)
    private readonly loanAccessService: ILoanAccessService,

    @Inject(LOAN_TOKENS.INSTALLMENT_ACCESS_SERVICE)
    private readonly loanInstallmentAccessService: ILoanInstallmentAccessService,

    @Inject(IMPORT_TOKENS.IMPORTED_MOVEMENT_ACCESS_SERVICE)
    private readonly importedMovementAccessService: IImportedMovementAccessService,

    @Inject(IMPORT_TOKENS.CATEGORY_MAPPING_ACCESS_SERVICE)
    private readonly categoryMappingAccessService: IMyMoneyCategoryMappingAccessService,

    @Inject(IMPORT_TOKENS.DESCRIPTION_RULE_ACCESS_SERVICE)
    private readonly descriptionRuleAccessService: IMyMoneyDescriptionRuleAccessService,

    @Inject(JOBS_TOKENS.SENT_REMINDER_ACCESS_SERVICE)
    private readonly sentReminderAccessService: ISentReminderAccessService,
  ) {}

  // today = fecha local del usuario ('YYYY-MM-DD'); el año en curso va hasta hoy
  public getYearInReview = async (userId: number, year: number, today: string): Promise<YearInReviewResult> => {
    const currentYear = Number(today.substring(0, 4));
    if (!Number.isInteger(year) || year > currentYear || year < currentYear - REVIEW_MAX_YEARS_BACK) {
      throw new BadRequestException(`The year must be between ${currentYear - REVIEW_MAX_YEARS_BACK} and ${currentYear}`);
    }
    return YearInReviewHelper.build(await this.buildInput(userId, year, today));
  };

  // Una vez por año y usuario (queda registrado en sentreminders), con la preferencia del resumen mensual.
  // year por defecto: el anterior al de today. dryRun arma todo sin enviar ni registrar.
  public sendAll = async (today: string, year: number | null, dryRun: boolean): Promise<MonthlySummaryRunModel> => {
    const reviewYear = year ?? Number(today.substring(0, 4)) - 1;
    const key = `year-in-review:${reviewYear}`;
    const appUrl = this.configService.get<string>(SPA_URL) ?? '';
    const users = (await this.userAccessService.getUsers()).filter(user => user.isEmailVerified);
    const results: MonthlySummaryResultModel[] = [];

    for (const user of users) {
      try {
        const settings = await this.dashboardManagerService.getFinancialSettings(user.id);
        if (!settings.monthlySummaryEmail) {
          results.push(new MonthlySummaryResultModel(user.id, 'optedOut'));
          continue;
        }
        const sentKeys = await this.sentReminderAccessService.getKeys(user.id);
        if (sentKeys.has(key)) {
          results.push(new MonthlySummaryResultModel(user.id, 'alreadySent'));
          continue;
        }
        const review = await this.getYearInReview(user.id, reviewYear, today);
        if (YearInReviewHelper.isEmpty(review)) {
          results.push(new MonthlySummaryResultModel(user.id, 'empty'));
          continue;
        }
        const language = settings.language as SummaryLanguage;
        const email = YearInReviewHelper.render({ language, userName: user.name, reviewUrl: `${appUrl}/year-in-review/${reviewYear}`, review });
        if (!dryRun) {
          await this.mailAccessService.sendHtmlEmail(user.email, email.subject, email.html, language);
          await this.sentReminderAccessService.record(user.id, [key], today);
        }
        results.push(new MonthlySummaryResultModel(user.id, dryRun ? 'dryRun' : 'sent'));
      } catch (error) {
        this.logger.error(`Year in review failed for user ${user.id}: ${error instanceof Error ? error.message : error}`);
        results.push(new MonthlySummaryResultModel(user.id, 'failed'));
      }
    }

    return new MonthlySummaryRunModel(today, dryRun, results);
  };

  private buildInput = async (userId: number, year: number, today: string): Promise<YearInReviewInput> => {
    const yearEnd = `${year}-12-31`;
    // El año en curso se corta hoy; uno terminado, el 31 de diciembre
    const cutoff = today < yearEnd ? today : yearEnd;
    const previousDecember = `${year - 1}-12`;
    const historyMonths = this.monthsBetween(previousDecember, cutoff.substring(0, 7)) + 1;

    const [history, savingsGoals, savingsOverview, loans, mappings, health] = await Promise.all([
      this.dashboardManagerService.getNetWorthHistory(userId, cutoff, historyMonths),
      this.savingsGoalAccessService.getAll(userId),
      this.dashboardManagerService.getSavingsOverview(userId, today),
      this.loanAccessService.getAll(userId),
      this.categoryMappingAccessService.getAll(userId),
      this.getHealth(userId, year, today),
    ]);

    const goalIds = savingsGoals.filter(g => g.currencyId === REVIEW_CURRENCY_ID).map(g => g.id);
    const borrowed = loans.filter(l => l.currencyId === REVIEW_CURRENCY_ID && l.direction !== LoanDirection.Lent);
    const [deposits, paidInstallments, spending] = await Promise.all([
      this.savingsDepositAccessService.getBySavingsGoalIds(goalIds),
      this.loanInstallmentAccessService.getPaidByLoanIds(borrowed.map(l => l.id)),
      mappings.length > 0 ? this.getSpending(userId, year, mappings) : Promise.resolve(null),
    ]);

    const points = history.currencies.find(c => c.currencyId === REVIEW_CURRENCY_ID)?.points ?? [];
    return {
      year,
      today,
      netWorthPoints: points.map(p => ({ month: p.month, total: Number(p.total), liabilities: Number(p.liabilities) })),
      firstBalanceMonth: history.firstBalanceMonth,
      savingsMovements: deposits.map(d => ({ date: this.toDateKey(d.depositDate) ?? '', amount: Number(d.amount), movementType: d.movementType })),
      payouts: savingsOverview.goals
        .filter(g => g.currencyId === REVIEW_CURRENCY_ID && g.payoutDate !== null && g.payoutAmount !== null)
        .map(g => ({ name: g.name, date: g.payoutDate!, amount: Number(g.payoutAmount), gain: g.actualYield })),
      // Una cuota pagada sin fecha de pago cuenta en su vencimiento, como en la evolución del patrimonio
      loanPayments: paidInstallments.map(i => ({
        date: this.toDateKey(i.paidDate ?? i.dueDate) ?? '',
        amount: Number(i.paidAmount ?? i.totalAmount),
      })),
      finishedLoans: borrowed
        .filter(l => l.statusId === LOAN_STATUS_COMPLETED && l.completedDate !== null)
        .map(l => ({ name: l.name, date: this.toDateKey(l.completedDate) ?? '' })),
      spending,
      health,
    };
  };

  // Consumo de MyMoney del año y del anterior, con la misma clasificación que los indicadores
  private getSpending = async (
    userId: number,
    year: number,
    mappings: MyMoneyCategoryMappingAccessModel[],
  ): Promise<YearInReviewInput['spending']> => {
    const months = this.yearMonths(year);
    const previousMonths = this.yearMonths(year - 1);
    const range = MyMoneyCashflowHelper.range([...previousMonths, ...months], CASHFLOW_MARGIN_DAYS);
    const [movements, rules] = await Promise.all([
      this.importedMovementAccessService.getBetween(userId, range.from, range.to),
      this.descriptionRuleAccessService.getAll(userId),
    ]);
    if (movements.length === 0) return null;

    const inputs = MyMoneyCashflowHelper.inputs({ movements, mappings, rules });
    const toMonths = (list: string[]): YearSpendingMonth[] =>
      MyMoneyCashflowHelper.summarize(inputs.movements, inputs.categories, inputs.rules, list).months
        .map(m => ({ month: m.month, consumption: m.consumption, movementCount: m.movementCount }));

    const byCategory = new Map<string, number>();
    months.forEach(month => MyMoneyCashflowHelper.monthDetail(inputs.movements, inputs.categories, month).consumptionByCategory
      .forEach(c => byCategory.set(c.categoryExternalId, (byCategory.get(c.categoryExternalId) ?? 0) + c.amount)));
    const names = new Map(mappings.map(m => [m.categoryExternalId, m.categoryName]));

    return {
      months: toMonths(months),
      previousYearMonths: toMonths(previousMonths),
      categories: [...byCategory.entries()].map(([id, amount]) => ({ name: names.get(id) ?? 'Sin categoría', amount })),
    };
  };

  // Los indicadores no tienen historia: solo se muestran para el año en curso o recién terminado (enero)
  private getHealth = async (userId: number, year: number, today: string): Promise<SummaryHealth | null> => {
    if (today > `${year + 1}-01-31`) return null;
    const health = await this.dashboardManagerService.getFinancialHealth(userId, today);
    return {
      cushionMonths: health.cushionMonths,
      savingsRate: health.savingsRate,
      debtRate: health.debtRate,
      source: health.source,
    };
  };

  private yearMonths = (year: number): string[] =>
    Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`);

  private monthsBetween = (from: string, to: string): number => {
    const [fromYear, fromMonth] = from.split('-').map(Number);
    const [toYear, toMonth] = to.split('-').map(Number);
    return (toYear - fromYear) * 12 + (toMonth - fromMonth);
  };

  // Date de la base (medianoche UTC) a YYYY-MM-DD
  private toDateKey = (date: Date | null): string | null => (date ? new Date(date).toISOString().slice(0, 10) : null);
}
