import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserAccessService } from '../../access/data/services/user-access.service';
import { MailAccessService } from '../../access/mail';
import { IAccountAccessService } from '../../access/contract/accounts';
import { ISentReminderAccessService } from '../../access/contract/reminders';
import { ACCOUNT_TOKENS, JOBS_TOKENS } from '../../utility/constants/injection-tokens.const';
import { SPA_URL } from '../../utility/constants';
import { MaturityEventType } from '../../utility/enums';
import { SummaryLanguage } from '../../utility/helpers/monthly-summary.helper';
import {
  ReminderLoan,
  ReminderMaturity,
  WeeklyRemindersHelper,
  WeeklyRemindersInput,
} from '../../utility/helpers/weekly-reminders.helper';
import { DashboardManagerService } from './dashboard-manager.service';
import { BudgetManagerService } from './budget-manager.service';
import { MonthlySummaryResultModel, MonthlySummaryRunModel } from '../models/jobs/monthly-summary-run.model';
import { DebtsLoanModel } from '../models/dashboard/debts-overview.model';
import { MaturityEventModel } from '../models/dashboard/maturity-calendar.model';

// Los avisos de la semana sin los datos del email (idioma, nombre y link)
export type WeeklyRemindersData = Omit<WeeklyRemindersInput, 'language' | 'userName' | 'appUrl'>;

// Como el resumen mensual, solo guaraníes por ahora
const REMINDER_CURRENCY_ID = 4;
// La semana del aviso: hoy y los 6 días siguientes
const WEEK_DAYS = 7;
// Ahorros que se avisan: los cobros de préstamos van con los préstamos y el fin de un préstamo no es un aviso
const SAVINGS_EVENTS = [MaturityEventType.SavingsMaturity, MaturityEventType.RotatingPayout];
// Saldos de cuentas sin actualizar hace más de un mes
const STALE_BALANCE_DAYS = 31;

// Avisos semanales por email (#311): lo dispara el workflow de GitHub los lunes llamando a
// POST /jobs/weekly-reminders. Usa los mismos managers que las pantallas para que los montos coincidan.
@Injectable()
export class WeeklyRemindersManagerService {
  private readonly logger = new Logger(WeeklyRemindersManagerService.name);

  constructor(
    private readonly userAccessService: UserAccessService,
    private readonly mailAccessService: MailAccessService,
    private readonly configService: ConfigService,
    private readonly dashboardManagerService: DashboardManagerService,
    private readonly budgetManagerService: BudgetManagerService,

    @Inject(ACCOUNT_TOKENS.ACCOUNT_ACCESS_SERVICE)
    private readonly accountAccessService: IAccountAccessService,

    @Inject(JOBS_TOKENS.SENT_REMINDER_ACCESS_SERVICE)
    private readonly sentReminderAccessService: ISentReminderAccessService,
  ) {}

  // Uno por uno: un error de un usuario no corta a los demás. dryRun arma todo sin enviar ni registrar.
  public sendAll = async (today: string, dryRun: boolean): Promise<MonthlySummaryRunModel> => {
    const users = (await this.userAccessService.getUsers()).filter(user => user.isEmailVerified);
    const results: MonthlySummaryResultModel[] = [];

    for (const user of users) {
      try {
        const settings = await this.dashboardManagerService.getFinancialSettings(user.id);
        if (!settings.weeklyRemindersEmail) {
          results.push(new MonthlySummaryResultModel(user.id, 'optedOut'));
          continue;
        }
        const [input, sentKeys] = await Promise.all([
          this.buildInput(user.id, user.name, settings.language as SummaryLanguage, today),
          this.sentReminderAccessService.getKeys(user.id),
        ]);
        const selection = WeeklyRemindersHelper.select(input, sentKeys);
        if (WeeklyRemindersHelper.isEmpty(selection.input)) {
          results.push(new MonthlySummaryResultModel(user.id, 'empty'));
          continue;
        }
        const email = WeeklyRemindersHelper.render(selection.input);
        if (!dryRun) {
          await this.mailAccessService.sendHtmlEmail(user.email, email.subject, email.html, selection.input.language);
          await this.sentReminderAccessService.record(user.id, selection.keysToRecord, today);
        }
        results.push(new MonthlySummaryResultModel(user.id, dryRun ? 'dryRun' : 'sent'));
      } catch (error) {
        this.logger.error(`Weekly reminders failed for user ${user.id}: ${error instanceof Error ? error.message : error}`);
        results.push(new MonthlySummaryResultModel(user.id, 'failed'));
      }
    }

    return new MonthlySummaryRunModel(today, dryRun, results);
  };

  private buildInput = async (userId: number, userName: string, language: SummaryLanguage, today: string): Promise<WeeklyRemindersInput> => ({
    ...(await this.getReminders(userId, today)),
    language,
    userName,
    appUrl: this.configService.get<string>(SPA_URL) ?? '',
  });

  // Lo que hay para avisar esta semana, sin filtrar lo ya avisado ni registrar nada: lo usa también el conector
  // de Claude (#314), que tiene que ver todo lo pendiente aunque ya haya salido en un email
  public getReminders = async (userId: number, today: string): Promise<WeeklyRemindersData> => {
    const from = today;
    const to = this.shiftDays(today, WEEK_DAYS - 1);
    const month = today.substring(0, 7);
    const inWeek = (date: string | null): date is string => !!date && date >= from && date <= to;

    const [debts, calendar, budget, forecast, accounts] = await Promise.all([
      this.dashboardManagerService.getDebtsOverview(userId, today),
      this.dashboardManagerService.getMaturityCalendar(userId, today),
      this.budgetManagerService.getSummary(userId, today),
      this.dashboardManagerService.getCashFlowForecast(userId, today),
      this.accountAccessService.getAll(userId),
    ]);

    // Cuota de la semana (clave: préstamo y fecha) y lo atrasado
    const toLoans = (loans: DebtsLoanModel[]): ReminderLoan[] => loans
      .filter(loan => loan.currencyId === REMINDER_CURRENCY_ID)
      .map(loan => ({
        key: `loan:${loan.loanId}:${loan.nextDueDate}`,
        name: loan.name,
        counterpartName: loan.counterpartName,
        dueDate: inWeek(loan.nextDueDate) ? loan.nextDueDate : null,
        amount: Number(loan.nextAmount),
        overdueCount: loan.overdueCount,
        overdueAmount: Number(loan.overdueAmount),
      }))
      .filter(loan => loan.dueDate !== null || loan.overdueCount > 0);

    const isSavingsEvent = (e: MaturityEventModel): boolean =>
      e.currencyId === REMINDER_CURRENCY_ID && SAVINGS_EVENTS.includes(e.type);
    const toMaturity = (e: MaturityEventModel): ReminderMaturity => ({
      key: `maturity:${e.type}:${e.sourceId}:${e.date}`,
      date: e.date,
      type: e.type,
      name: e.name,
      amount: Number(e.amount),
    });

    // Presupuesto: categorías que pasaron el tope este mes (se avisa una vez por mes y categoría)
    const overBudget = budget.categories
      .filter(c => c.status === 'bad' && c.amount !== null)
      .map(c => ({ key: `budget:${c.categoryExternalId}:${month}`, name: c.name, spent: c.spent, budget: c.amount! }));

    // Proyección: el primer mes en rojo (una vez por ese mes)
    const redMonth = forecast.currencyId === REMINDER_CURRENCY_ID ? forecast.months.find(m => m.closing < 0) : undefined;

    // Saldos sin actualizar hace más de un mes (una vez por mes)
    const hasActiveAccounts = accounts.some(account => account.isActive);

    return {
      from,
      to,
      installments: toLoans(debts.borrowed),
      collections: toLoans(debts.lent),
      maturities: calendar.months.flatMap(m => m.events).filter(e => isSavingsEvent(e) && inWeek(e.date)).map(toMaturity),
      overdueMaturities: calendar.overdue.filter(isSavingsEvent).map(toMaturity),
      overBudget,
      forecast: redMonth ? { key: `forecast:${redMonth.month}`, month: redMonth.month, closing: redMonth.closing } : null,
      staleBalances: hasActiveAccounts && (forecast.balanceDate === null || forecast.balanceDate < this.shiftDays(today, -STALE_BALANCE_DAYS))
        ? { key: `balances:${month}`, lastUpdate: forecast.balanceDate }
        : null,
    };
  };

  private shiftDays = (date: string, days: number): string =>
    new Date(new Date(`${date}T00:00:00Z`).getTime() + days * 24 * 60 * 60 * 1000).toISOString().substring(0, 10);
}
