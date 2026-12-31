import { signalStore, withState, withMethods, patchState, withComputed } from '@ngrx/signals';
import { inject, computed } from '@angular/core';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { pipe, tap, switchMap, catchError, of } from 'rxjs';
import { RecurringExpensesSummaryApiModel, SaveRecurringExpenseApiRequest } from '../models/api/recurring-expenses';
import { RecurringExpenseApiService } from '../services/api/recurring-expense-api.service';
import { useLoadingStore } from './loading.store';
import { localToday } from './local-today';

// Gastos recurrentes detectados en MyMoney (#312)
export interface RecurringExpensesState {
  summary: RecurringExpensesSummaryApiModel | null;
  isLoading: boolean;
  error: string | null;
}

const initialState: RecurringExpensesState = {
  summary: null,
  isLoading: false,
  error: null,
};

export const RecurringExpensesStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),

  withComputed((store) => ({
    pending: computed(() => store.summary()?.items.filter(i => i.status === 'pending') ?? []),
    confirmed: computed(() => store.summary()?.items.filter(i => i.status === 'confirmed') ?? []),
    ignored: computed(() => store.summary()?.ignored ?? []),
  })),

  withMethods((store,
    recurringExpenseApiService = inject(RecurringExpenseApiService),
    loadingStore = useLoadingStore(),
  ) => {
    // Siempre va a la api: la detección cambia con cada import de MyMoney
    const load = rxMethod<void>(
      pipe(
        tap(() => patchState(store, { isLoading: true, error: null })),
        switchMap(() => recurringExpenseApiService.getSummary(localToday()).pipe(
          tap(summary => patchState(store, { summary, isLoading: false })),
          catchError(() => {
            patchState(store, { isLoading: false, error: 'Failed to load recurring expenses' });
            return of(null);
          }),
        ))
      )
    );

    return {
      load,

      save: (request: SaveRecurringExpenseApiRequest) => {
        loadingStore.setLoading();
        return recurringExpenseApiService.save(request).pipe(
          tap(() => {
            loadingStore.setLoadingSuccess();
            load();
          }),
          catchError(error => {
            loadingStore.setLoadingSuccess();
            throw error;
          }),
        );
      },

      clearAll: () => patchState(store, initialState),
    };
  })
);

export const useRecurringExpensesStore = (): InstanceType<typeof RecurringExpensesStore> => inject(RecurringExpensesStore);
