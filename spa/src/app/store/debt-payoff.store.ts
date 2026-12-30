import { signalStore, withState, withMethods, patchState } from '@ngrx/signals';
import { inject } from '@angular/core';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { pipe, tap, switchMap, catchError, of, debounceTime } from 'rxjs';
import { PayoffPlanApiModel } from '../models/api/loans';
import { LoanApiService } from '../services/api/loan-api.service';
import { localToday } from './local-today';

// Plan para salir de deudas (#310). Se recalcula en el API al cambiar el extra o la moneda
export interface DebtPayoffState {
  plan: PayoffPlanApiModel | null;
  isLoading: boolean;
  error: string | null;
}

const initialState: DebtPayoffState = {
  plan: null,
  isLoading: false,
  error: null,
};

export interface DebtPayoffQuery {
  extra: number;
  currencyId: number | null;
}

export const DebtPayoffStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),

  withMethods((store, loanApiService = inject(LoanApiService)) => ({
    // Mientras se escribe el monto no se pide en cada tecla
    loadPlan: rxMethod<DebtPayoffQuery>(
      pipe(
        debounceTime(300),
        tap(() => patchState(store, { isLoading: true, error: null })),
        switchMap(query => loanApiService.getPayoffPlan(query.extra, localToday(), query.currencyId).pipe(
          tap(plan => patchState(store, { plan, isLoading: false })),
          catchError(() => {
            patchState(store, { isLoading: false, error: 'Failed to load payoff plan' });
            return of(null);
          }),
        ))
      )
    ),

    clearAll: () => patchState(store, initialState),
  }))
);

export const useDebtPayoffStore = (): InstanceType<typeof DebtPayoffStore> => inject(DebtPayoffStore);
