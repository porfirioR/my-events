import { signalStore, withState, withMethods, patchState, withComputed } from '@ngrx/signals';
import { inject, computed } from '@angular/core';
import { useCurrencyStore } from './currency.store';
import { useFinancialInstitutionsStore } from './financial-institutions.store';
import { useAccountsStore } from './accounts.store';
import { useAssetsStore } from './assets.store';
import { useBudgetsStore } from './budgets.store';
import { useRecurringExpensesStore } from './recurring-expenses.store';
import { useDebtPayoffStore } from './debt-payoff.store';
import { useYearInReviewStore } from './year-in-review.store';
import { useDashboardStore } from './dashboard.store';
import { useCollaboratorStore, useSavingsStore, useTransactionStore, useTravelStore } from '.';

export interface AuthState {
  userId: number | null;
  email: string | null;
  name: string | null;
  surname: string | null;
  token: string | null;
  isAuthenticated: boolean;
  isEmailVerified: boolean;
  loginLoading: boolean;
  collaboratorId: number | null;
  error: string | null;
}

export const AuthStore = signalStore(
  { providedIn: 'root' },
  withState<AuthState>({
    userId: null,
    email: null,
    name: null,
    surname: null,
    token: null,
    isAuthenticated: false,
    isEmailVerified: false,
    loginLoading: false,
    collaboratorId: null,
    error: null
  }),
  withComputed((store) => ({
    isLoggedIn: computed(() => store.isAuthenticated() && !!store.token()),
    currentUser: computed(() => store.userId()),
    currentUserName: computed(() => `${store.name()} ${store.surname()}`),
    currentUserEmail: computed(() => store.email()),
    currentUserCollaborator: computed(() => store.collaboratorId()),
    needsEmailVerification: computed(() => 
      store.isAuthenticated() && !store.isEmailVerified()
    ),
  })),
  withMethods((store, 
    currencyStore = useCurrencyStore(),
    collaboratorStore = useCollaboratorStore(),
    transactionStore = useTransactionStore(),
    savingsStore = useSavingsStore(),
    travelStore = useTravelStore(),
    financialInstitutionsStore = useFinancialInstitutionsStore(),
    accountsStore = useAccountsStore(),
    assetsStore = useAssetsStore(),
    budgetsStore = useBudgetsStore(),
    recurringExpensesStore = useRecurringExpensesStore(),
    debtPayoffStore = useDebtPayoffStore(),
    yearInReviewStore = useYearInReviewStore(),
    dashboardStore = useDashboardStore(),
  ) => ({
    loginStart: () => patchState(store, { loginLoading: true, error: null }),

    loginSuccess: (
      userId: number,
      token: string,
      email: string,
      name: string,
      surname: string,
      collaboratorId: number,
      isEmailVerified: boolean = false
    ) => {
      patchState(store, {
        userId,
        email,
        name,
        surname,
        token,
        isAuthenticated: true,
        isEmailVerified: isEmailVerified,
        loginLoading: false,
        collaboratorId,
        error: null
      });

      // Nota: no se precargan aquí travels/transactions/savings-goals/collaborators —
      // cada página de categoría los carga (de forma perezosa y con guard contra recargas)
      // cuando el usuario navega a ella. Ver home.component.ts para lo que sí se carga al inicio.
    },

    loginFailure: (error: string) => patchState(store, {
      userId: null,
      email: null,
      name: null,
      surname: null,
      token: null,
      isAuthenticated: false,
      loginLoading: false,
      collaboratorId: null,
      error
    }),

    // Cerrar sesión
    logout: () => {
      patchState(store, {
        userId: null,
        email: null,
        name: null,
        surname: null,
        token: null,
        isAuthenticated: false,
        isEmailVerified: false,
        loginLoading: false,
        collaboratorId: null,
        error: null
      });

      currencyStore.clearCurrencies();
      collaboratorStore.clearCollaborators();
      transactionStore.clearTransactions();
      savingsStore.clearAll();
      travelStore.clearAll();
      financialInstitutionsStore.clearAll();
      accountsStore.clearAll();
      assetsStore.clearAll();
      budgetsStore.clearAll();
      recurringExpensesStore.clearAll();
      debtPayoffStore.clearAll();
      yearInReviewStore.clearAll();
      dashboardStore.clearFinancialData();
    },

    updateEmailVerificationStatus: (isVerified: boolean) => {
      patchState(store, { isEmailVerified: isVerified });
    },

    // Restaurar sesión desde localStorage
    restoreSession: (userId: number, token: string, email: string, name: string, surname: string, isEmailVerified: boolean, collaboratorId: number) => {
      patchState(store, {
        userId,
        email,
        name,
        surname,
        token,
        isAuthenticated: true,
        loginLoading: false,
        error: null,
        isEmailVerified,
        collaboratorId
      });

      // Ver comentario en loginSuccess: la carga de datos por categoría es perezosa.
    },

    clearError: () => patchState(store, { error: null })
  }))
);

export const useAuthStore = (): InstanceType<typeof AuthStore> => {
  return inject(AuthStore);
};