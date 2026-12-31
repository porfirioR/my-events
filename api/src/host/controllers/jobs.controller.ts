import { Controller, HttpCode, Inject, Post, Query, UseGuards } from '@nestjs/common';
import { Public } from '../decorators/public.decorator';
import { JobsSecretGuard } from '../guards/jobs-secret.guard';
import { JOBS_TOKENS } from '../../utility/constants/injection-tokens.const';
import { MonthlySummaryManagerService } from '../../manager/services/monthly-summary-manager.service';
import { WeeklyRemindersManagerService } from '../../manager/services/weekly-reminders-manager.service';
import { YearInReviewManagerService } from '../../manager/services/year-in-review-manager.service';
import { MonthlySummaryRunModel } from '../../manager/models/jobs/monthly-summary-run.model';

// Tareas programadas (#263): sin JWT de usuario, protegidas por el secreto compartido con GitHub Actions
@Controller('jobs')
@Public()
@UseGuards(JobsSecretGuard)
export class JobsController {
  constructor(
    @Inject(JOBS_TOKENS.MONTHLY_SUMMARY_MANAGER_SERVICE)
    private readonly monthlySummaryManagerService: MonthlySummaryManagerService,
    @Inject(JOBS_TOKENS.WEEKLY_REMINDERS_MANAGER_SERVICE)
    private readonly weeklyRemindersManagerService: WeeklyRemindersManagerService,
    @Inject(JOBS_TOKENS.YEAR_IN_REVIEW_MANAGER_SERVICE)
    private readonly yearInReviewManagerService: YearInReviewManagerService,
  ) {}

  // Avisos semanales por email (#311): lo que vence en los próximos 7 días y lo atrasado. Mismos
  // parámetros que el resumen mensual.
  @Post('weekly-reminders')
  @HttpCode(200)
  async sendWeeklyReminders(@Query('today') today?: string, @Query('dryRun') dryRun?: string): Promise<MonthlySummaryRunModel> {
    return this.weeklyRemindersManagerService.sendAll(this.toToday(today), dryRun === 'true');
  }

  // Resumen del año por email (#313): una vez por año y usuario. year por defecto es el anterior al de today.
  @Post('year-in-review')
  @HttpCode(200)
  async sendYearInReview(
    @Query('today') today?: string,
    @Query('year') year?: string,
    @Query('dryRun') dryRun?: string,
  ): Promise<MonthlySummaryRunModel> {
    const reviewYear = year && /^\d{4}$/.test(year) ? +year : null;
    return this.yearInReviewManagerService.sendAll(this.toToday(today), reviewYear, dryRun === 'true');
  }

  // Resumen mensual por email. today ('YYYY-MM-DD') por defecto es hoy en Paraguay; dryRun=true arma
  // los emails sin enviarlos.
  @Post('monthly-summary')
  @HttpCode(200)
  async sendMonthlySummary(@Query('today') today?: string, @Query('dryRun') dryRun?: string): Promise<MonthlySummaryRunModel> {
    return this.monthlySummaryManagerService.sendAll(this.toToday(today), dryRun === 'true');
  }

  private toToday = (today?: string): string =>
    today && /^\d{4}-\d{2}-\d{2}$/.test(today)
      ? today
      : new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion' }).format(new Date());
}
