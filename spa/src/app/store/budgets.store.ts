import { signalStore, withState, withMethods, patchState, withComputed } from '@ngrx/signals';
import { inject, computed } from '@angular/core';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { pipe, tap, switchMap, catchError, of } from 'rxjs';
import { BudgetSummaryApiModel, SaveBudgetApiRequest } from '../models/api/budgets';
import { BudgetApiService } from '../services/api/budget-api.service';
import { useLoadingStore } from './loading.store';
import { localToday } from './local-today';

// Presupuesto mensual por categoría de MyMoney (#309)
export interface BudgetsState {
  // 'YYYY-MM' que se está mirando; null = el mes actual
  month: string | null;
  summary: BudgetSummaryApiModel | null;
  isLoading: boolean;
  error: string | null;
}

const initialState: BudgetsState = {
  month: null,
  summary: null,
  isLoading: false,
  error: null,
};

export const BudgetsStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),

  withComputed((store) => ({
    currentMonth: computed(() => localToday().slice(0, 7)),
    selectedMonth: computed(() => store.month() ?? localToday().slice(0, 7)),
    budgeted: computed(() => store.summary()?.categories.filter(c => c.amount !== null) ?? []),
    unbudgeted: computed(() => store.summary()?.categories.filter(c => c.amount === null) ?? []),
    // Las pasadas y las que están cerca del tope, para la tarjeta del dashboard
    alerts: computed(() => store.summary()?.categories.filter(c => c.status === 'bad' || c.status === 'warning') ?? []),
  })),

  withMethods((store,
    budgetApiService = inject(BudgetApiService),
    loadingStore = useLoadingStore(),
  ) => {
    // Siempre va a la api: el consumo cambia con cada import de MyMoney
    const loadSummary = rxMethod<string | null>(
      pipe(
        tap(month => patchState(store, { month, isLoading: true, error: null })),
        switchMap(month => budgetApiService.getSummary(localToday(), month ?? undefined).pipe(
          tap(summary => patchState(store, { summary, isLoading: false })),
          catchError(() => {
            patchState(store, { isLoading: false, error: 'Failed to load budgets' });
            return of(null);
          }),
        ))
      )
    );

    return {
      loadSummary,

      reload: (): void => { loadSummary(store.month()); },

      setBudget: (categoryExternalId: string, request: SaveBudgetApiRequest) => {
        loadingStore.setLoading();
        return budgetApiService.setBudget(categoryExternalId, request).pipe(
          tap(() => {
            loadingStore.setLoadingSuccess();
            loadSummary(store.month());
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

export const useBudgetsStore = (): InstanceType<typeof BudgetsStore> => inject(BudgetsStore);
