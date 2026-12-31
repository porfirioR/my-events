import { signalStore, withState, withMethods, patchState } from '@ngrx/signals';
import { inject } from '@angular/core';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { pipe, tap, switchMap, catchError, of } from 'rxjs';
import { YearInReviewApiModel } from '../models/api/dashboard/year-in-review-api.model';
import { DashboardApiService } from '../services/api/dashboard-api.service';
import { localToday } from './local-today';

// Resumen del año (#313): la pantalla "Tu año"
export interface YearInReviewState {
  review: YearInReviewApiModel | null;
  isLoading: boolean;
  error: string | null;
}

const initialState: YearInReviewState = {
  review: null,
  isLoading: false,
  error: null,
};

export const YearInReviewStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),

  withMethods((store, dashboardApiService = inject(DashboardApiService)) => ({
    // Siempre va a la api: cambia con cada saldo, cuota o import de MyMoney
    load: rxMethod<number>(
      pipe(
        tap(() => patchState(store, { review: null, isLoading: true, error: null })),
        switchMap(year => dashboardApiService.getYearInReview(year, localToday()).pipe(
          tap(review => patchState(store, { review, isLoading: false })),
          catchError(() => {
            patchState(store, { isLoading: false, error: 'Failed to load year in review' });
            return of(null);
          }),
        ))
      )
    ),

    clearAll: () => patchState(store, initialState),
  }))
);

export const useYearInReviewStore = (): InstanceType<typeof YearInReviewStore> => inject(YearInReviewStore);
