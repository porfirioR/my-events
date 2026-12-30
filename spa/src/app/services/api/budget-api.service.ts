import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BudgetSummaryApiModel, SaveBudgetApiRequest } from '../../models/api/budgets';

// Presupuesto mensual por categoría de MyMoney (#309). today = fecha local del usuario
@Injectable({ providedIn: 'root' })
export class BudgetApiService {
  private readonly section = 'budgets';

  constructor(private readonly httpClient: HttpClient) {}

  getSummary = (today: string, month?: string): Observable<BudgetSummaryApiModel> =>
    this.httpClient.get<BudgetSummaryApiModel>(`${this.section}/summary`, { params: month ? { today, month } : { today } });

  setBudget = (categoryExternalId: string, request: SaveBudgetApiRequest): Observable<void> =>
    this.httpClient.put<void>(`${this.section}/${encodeURIComponent(categoryExternalId)}`, request);
}
