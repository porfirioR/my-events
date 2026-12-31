import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { RecurringExpensesSummaryApiModel, SaveRecurringExpenseApiRequest } from '../../models/api/recurring-expenses';

// Gastos recurrentes detectados en MyMoney (#312). today = fecha local del usuario
@Injectable({ providedIn: 'root' })
export class RecurringExpenseApiService {
  private readonly section = 'imports/mymoney/recurring-expenses';

  constructor(private readonly httpClient: HttpClient) {}

  getSummary = (today: string): Observable<RecurringExpensesSummaryApiModel> =>
    this.httpClient.get<RecurringExpensesSummaryApiModel>(this.section, { params: { today } });

  save = (request: SaveRecurringExpenseApiRequest): Observable<void> =>
    this.httpClient.put<void>(this.section, request);
}
