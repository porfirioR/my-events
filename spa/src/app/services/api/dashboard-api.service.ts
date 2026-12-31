import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { DashboardSummaryApiModel } from '../../models/api/dashboard/dashboard-summary-api.model';
import { NetWorthSummaryApiModel } from '../../models/api/dashboard/net-worth-summary-api.model';
import { CashFlowForecastApiModel } from '../../models/api/dashboard/cash-flow-forecast-api.model';
import { NetWorthHistoryApiModel } from '../../models/api/dashboard/net-worth-history-api.model';
import { MaturityCalendarApiModel } from '../../models/api/dashboard/maturity-calendar-api.model';
import { DebtsOverviewApiModel } from '../../models/api/dashboard/debts-overview-api.model';
import { YearInReviewApiModel } from '../../models/api/dashboard/year-in-review-api.model';
import { FinancialHealthApiModel, FinancialSettingsApiModel, UpsertFinancialSettingsApiRequest } from '../../models/api/dashboard/financial-health-api.model';

@Injectable({ providedIn: 'root' })
export class DashboardApiService {
  private readonly section = 'dashboard';

  constructor(private readonly httpClient: HttpClient) {}

  getSummary = (): Observable<DashboardSummaryApiModel> =>
    this.httpClient.get<DashboardSummaryApiModel>(`${this.section}/summary`);

  // today = fecha local: los bienes (#308) se valúan a ese día
  getNetWorth = (today: string): Observable<NetWorthSummaryApiModel> =>
    this.httpClient.get<NetWorthSummaryApiModel>(`${this.section}/net-worth`, { params: { today } });

  // Proyección de lo disponible (#307): months meses desde el de today
  getCashFlowForecast = (today: string, months: number): Observable<CashFlowForecastApiModel> =>
    this.httpClient.get<CashFlowForecastApiModel>(`${this.section}/cash-flow-forecast`, { params: { today, months } });

  // Evolución mes a mes (#229): los últimos months meses hasta el de today
  getNetWorthHistory = (today: string, months: number): Observable<NetWorthHistoryApiModel> =>
    this.httpClient.get<NetWorthHistoryApiModel>(`${this.section}/net-worth/history`, { params: { today, months } });

  // today = fecha local ('YYYY-MM-DD'): el servidor está en UTC
  getMaturities = (today: string): Observable<MaturityCalendarApiModel> =>
    this.httpClient.get<MaturityCalendarApiModel>(`${this.section}/maturities`, { params: { today } });

  getDebts = (today: string): Observable<DebtsOverviewApiModel> =>
    this.httpClient.get<DebtsOverviewApiModel>(`${this.section}/debts`, { params: { today } });

  getHealth = (today: string): Observable<FinancialHealthApiModel> =>
    this.httpClient.get<FinancialHealthApiModel>(`${this.section}/health`, { params: { today } });

  // Resumen del año (#313); el año en curso va hasta today
  getYearInReview = (year: number, today: string): Observable<YearInReviewApiModel> =>
    this.httpClient.get<YearInReviewApiModel>(`${this.section}/year-in-review`, { params: { year, today } });

  getFinancialSettings = (): Observable<FinancialSettingsApiModel> =>
    this.httpClient.get<FinancialSettingsApiModel>(`${this.section}/financial-settings`);

  upsertFinancialSettings = (request: UpsertFinancialSettingsApiRequest): Observable<FinancialSettingsApiModel> =>
    this.httpClient.put<FinancialSettingsApiModel>(`${this.section}/financial-settings`, request);
}