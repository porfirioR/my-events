import { Body, Controller, Get, Inject, Put, Query, UseGuards } from '@nestjs/common';
import { PrivateEndpointGuard } from '../guards/private-endpoint.guard';
import { CurrentUserService } from '../services/current-user.service';
import { DashboardManagerService } from '../../manager/services/dashboard-manager.service';
import { DashboardSummaryModel } from '../../manager/models/dashboard/dashboard-summary.model';
import { NetWorthSummaryModel } from '../../manager/models/dashboard/net-worth-summary.model';
import { NetWorthHistoryModel } from '../../manager/models/dashboard/net-worth-history.model';
import { MaturityCalendarModel } from '../../manager/models/dashboard/maturity-calendar.model';
import { CashFlowForecastModel } from '../../manager/models/dashboard/cash-flow-forecast.model';
import { DebtsOverviewModel } from '../../manager/models/dashboard/debts-overview.model';
import { FinancialHealthModel, FinancialSettingsModel } from '../../manager/models/dashboard/financial-health.model';
import { UpsertFinancialSettingsRequest } from '../../manager/models/dashboard/upsert-financial-settings-request';
import { UpsertFinancialSettingsApiRequest } from '../models/dashboard/upsert-financial-settings-api-request';
import { YearInReviewManagerService } from '../../manager/services/year-in-review-manager.service';
import { YearInReviewResult } from '../../utility/helpers/year-in-review.helper';
import { DASHBOARD_TOKENS, JOBS_TOKENS } from '../../utility/constants/injection-tokens.const';

@Controller('dashboard')
@UseGuards(PrivateEndpointGuard)
export class DashboardController {
  constructor(
    private readonly currentUserService: CurrentUserService,
    @Inject(DASHBOARD_TOKENS.MANAGER_SERVICE)
    private readonly dashboardManagerService: DashboardManagerService,
    @Inject(JOBS_TOKENS.YEAR_IN_REVIEW_MANAGER_SERVICE)
    private readonly yearInReviewManagerService: YearInReviewManagerService,
  ) {}

  @Get('summary')
  async getSummary(): Promise<DashboardSummaryModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    return this.dashboardManagerService.getSummary(userId);
  }

  // today = fecha local del usuario: el valor de los bienes (#308) se calcula a ese día
  @Get('net-worth')
  async getNetWorth(@Query('today') today?: string): Promise<NetWorthSummaryModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    return this.dashboardManagerService.getNetWorth(userId, this.toToday(today));
  }

  // Evolución mes a mes (#229); months = cantidad de meses hasta el de today (por defecto 12)
  @Get('net-worth/history')
  async getNetWorthHistory(@Query('today') today?: string, @Query('months') months?: string): Promise<NetWorthHistoryModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    return this.dashboardManagerService.getNetWorthHistory(userId, this.toToday(today), months ? +months : undefined);
  }

  // today = fecha local del usuario ('YYYY-MM-DD'): el servidor está en UTC y de noche ya sería mañana
  @Get('maturities')
  async getMaturityCalendar(@Query('today') today?: string): Promise<MaturityCalendarModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    return this.dashboardManagerService.getMaturityCalendar(userId, this.toToday(today));
  }

  // Proyección de lo disponible mes a mes (#307); months = cantidad de meses desde el actual (por defecto 12)
  @Get('cash-flow-forecast')
  async getCashFlowForecast(@Query('today') today?: string, @Query('months') months?: string): Promise<CashFlowForecastModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    return this.dashboardManagerService.getCashFlowForecast(userId, this.toToday(today), months ? +months : undefined);
  }

  @Get('debts')
  async getDebtsOverview(@Query('today') today?: string): Promise<DebtsOverviewModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    return this.dashboardManagerService.getDebtsOverview(userId, this.toToday(today));
  }

  // Indicadores de salud financiera del mes de today (#228)
  @Get('health')
  async getFinancialHealth(@Query('today') today?: string): Promise<FinancialHealthModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    return this.dashboardManagerService.getFinancialHealth(userId, this.toToday(today));
  }

  // Resumen del año (#313): year = 'YYYY' (por defecto el de today); el año en curso va hasta today
  @Get('year-in-review')
  async getYearInReview(@Query('year') year?: string, @Query('today') today?: string): Promise<YearInReviewResult> {
    const userId = await this.currentUserService.getCurrentUserId();
    const date = this.toToday(today);
    return this.yearInReviewManagerService.getYearInReview(userId, year ? +year : Number(date.substring(0, 4)), date);
  }

  // Ingreso neto, gasto esencial y umbrales cargados en el perfil
  @Get('financial-settings')
  async getFinancialSettings(): Promise<FinancialSettingsModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    return this.dashboardManagerService.getFinancialSettings(userId);
  }

  @Put('financial-settings')
  async upsertFinancialSettings(@Body() apiRequest: UpsertFinancialSettingsApiRequest): Promise<FinancialSettingsModel> {
    const userId = await this.currentUserService.getCurrentUserId();
    const request = new UpsertFinancialSettingsRequest(
      userId,
      this.toNumberOrNull(apiRequest.monthlyNetIncome),
      this.toNumberOrNull(apiRequest.monthlyEssentialExpense),
      +apiRequest.cushionGreenMonths,
      +apiRequest.cushionYellowMonths,
      +apiRequest.savingsGreenPercentage,
      +apiRequest.savingsYellowPercentage,
      +apiRequest.debtGreenPercentage,
      +apiRequest.debtYellowPercentage,
      apiRequest.monthlySummaryEmail !== false && apiRequest.monthlySummaryEmail !== 'false',
      apiRequest.language ?? 'es',
      apiRequest.weeklyRemindersEmail !== false && apiRequest.weeklyRemindersEmail !== 'false',
    );
    return this.dashboardManagerService.upsertFinancialSettings(request);
  }

  private toNumberOrNull = (value: number | string | null | undefined): number | null =>
    value === null || value === undefined || value === '' ? null : +value;

  private toToday = (today?: string): string =>
    today && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : new Date().toISOString().slice(0, 10);
}