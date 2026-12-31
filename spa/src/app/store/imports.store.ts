import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { catchError, concatMap, exhaustMap, mergeMap, of, pipe, switchMap, tap } from 'rxjs';
import { MyMoneyPreviewApiModel } from '../models/api/imports/mymoney-preview-api.model';
import { MyMoneyImportResultApiModel } from '../models/api/imports/mymoney-import-api.model';
import {
  ApplyMyMoneyPayoutApiRequest,
  ApplyMyMoneyReconciliationApiRequest,
  MyMoneyReconciliationApiModel,
  MyMoneyReconciliationApplyResultApiModel,
} from '../models/api/imports/mymoney-reconciliation-api.model';
import {
  MyMoneyCategoryMappingApiModel,
  MyMoneyCategorySyncApiModel,
  MyMoneyDescriptionRuleApiModel,
  UpdateMyMoneyCategoryMappingApiRequest,
  UpsertMyMoneyDescriptionRuleApiRequest,
} from '../models/api/imports/mymoney-mapping-api.model';
import { ImportApiService } from '../services/api/import-api.service';

export interface ImportsState {
  // Último archivo de MyMoney leído; no se guarda nada en la base (#230)
  myMoneyPreview: MyMoneyPreviewApiModel | null;
  isMyMoneyPreviewLoading: boolean;
  // Error de red o del servidor (un archivo inválido no es error: viene con valid = false)
  myMoneyPreviewError: string | null;

  // Resultado de guardar los movimientos del archivo (#232)
  myMoneyImport: MyMoneyImportResultApiModel | null;
  isMyMoneyImporting: boolean;
  myMoneyImportError: string | null;

  // Mapeo de categorías y descripciones (#231)
  categoryMappings: MyMoneyCategoryMappingApiModel[];
  isCategoryMappingsLoading: boolean;
  categoryMappingsError: string | null;
  // Resultado de la última sincronización desde un export (se limpia al salir de la pantalla)
  categorySync: MyMoneyCategorySyncApiModel | null;
  isCategorySyncLoading: boolean;
  // Ids de categorías que se están guardando, para deshabilitar su fila
  savingMappingIds: number[];
  descriptionRules: MyMoneyDescriptionRuleApiModel[];
  isDescriptionRuleSaving: boolean;

  // Conciliación del mes elegido (#233)
  reconciliation: MyMoneyReconciliationApiModel | null;
  isReconciliationLoading: boolean;
  reconciliationError: string | null;
  isReconciliationApplying: boolean;
  // Resultado del último "Conciliar" (cuántas, cuántas se pagaron y las que fallaron)
  reconciliationApplyResult: Omit<MyMoneyReconciliationApplyResultApiModel, 'reconciliation'> | null;
}

// Al cambiar o quitar el archivo se limpia también el resultado de la importación anterior
const initialPreviewState = {
  myMoneyPreview: null,
  isMyMoneyPreviewLoading: false,
  myMoneyPreviewError: null,
  myMoneyImport: null,
  isMyMoneyImporting: false,
  myMoneyImportError: null,
};

const initialState: ImportsState = {
  ...initialPreviewState,
  categoryMappings: [],
  isCategoryMappingsLoading: false,
  categoryMappingsError: null,
  categorySync: null,
  isCategorySyncLoading: false,
  savingMappingIds: [],
  descriptionRules: [],
  isDescriptionRuleSaving: false,
  reconciliation: null,
  isReconciliationLoading: false,
  reconciliationError: null,
  isReconciliationApplying: false,
  reconciliationApplyResult: null,
};

export interface SaveDescriptionRuleParams {
  id: number | null;
  request: UpsertMyMoneyDescriptionRuleApiRequest;
  onSuccess?: () => void;
}

export const ImportsStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withMethods((store, importApiService = inject(ImportApiService)) => ({
    // onLoaded corre cuando el preview ya llegó: el preview compara contra el mapeo guardado, así que lo
    // que cambie el mapeo (sincronizar categorías) tiene que ir después
    previewMyMoney: rxMethod<{ file: File; onLoaded?: () => void }>(
      pipe(
        tap(() => patchState(store, { isMyMoneyPreviewLoading: true, myMoneyPreviewError: null, myMoneyPreview: null })),
        switchMap(({ file, onLoaded }) =>
          importApiService.previewMyMoney(file).pipe(
            tap(myMoneyPreview => {
              patchState(store, { myMoneyPreview, isMyMoneyPreviewLoading: false });
              onLoaded?.();
            }),
            catchError(() => {
              patchState(store, { myMoneyPreviewError: 'Failed to read MyMoney export', isMyMoneyPreviewLoading: false });
              return of(null);
            }),
          ),
        ),
      ),
    ),

    clearMyMoneyPreview: () => patchState(store, initialPreviewState),

    // ==================== CONCILIACIÓN (#233) ====================

    loadReconciliation: rxMethod<string>(
      pipe(
        tap(() => patchState(store, { isReconciliationLoading: true, reconciliationError: null, reconciliationApplyResult: null })),
        switchMap(month =>
          importApiService.getReconciliation(month).pipe(
            tap(reconciliation => patchState(store, { reconciliation, isReconciliationLoading: false })),
            catchError(() => {
              patchState(store, { reconciliation: null, reconciliationError: 'Failed to load reconciliation', isReconciliationLoading: false });
              return of(null);
            }),
          ),
        ),
      ),
    ),

    // La respuesta trae la conciliación del mes ya actualizada
    applyReconciliation: rxMethod<ApplyMyMoneyReconciliationApiRequest>(
      pipe(
        tap(() => patchState(store, { isReconciliationApplying: true, reconciliationApplyResult: null })),
        exhaustMap(request =>
          importApiService.applyReconciliation(request).pipe(
            tap(({ reconciliation, ...result }) => patchState(store, {
              reconciliation,
              reconciliationApplyResult: result,
              isReconciliationApplying: false,
            })),
            catchError(() => {
              patchState(store, { isReconciliationApplying: false });
              return of(null);
            }),
          ),
        ),
      ),
    ),

    // Concilia un retiro con el cobro de su ahorro (#286); la respuesta trae la conciliación actualizada
    applyPayout: rxMethod<ApplyMyMoneyPayoutApiRequest>(
      pipe(
        tap(() => patchState(store, { isReconciliationApplying: true, reconciliationApplyResult: null })),
        exhaustMap(request =>
          importApiService.applyPayout(request).pipe(
            tap(({ reconciliation }) => patchState(store, { reconciliation, isReconciliationApplying: false })),
            catchError(() => {
              patchState(store, { isReconciliationApplying: false });
              return of(null);
            }),
          ),
        ),
      ),
    ),

    // "No corresponde": la transferencia no paga ninguna cuota (se deshace con unreconcile)
    ignoreReconciliation: rxMethod<{ month: string; importedMovementId: number }>(
      pipe(
        tap(() => patchState(store, { isReconciliationApplying: true, reconciliationApplyResult: null })),
        concatMap(({ month, importedMovementId }) =>
          importApiService.ignoreReconciliation(month, importedMovementId).pipe(
            tap(reconciliation => patchState(store, { reconciliation, isReconciliationApplying: false })),
            catchError(() => {
              patchState(store, { isReconciliationApplying: false });
              return of(null);
            }),
          ),
        ),
      ),
    ),

    unreconcile: rxMethod<{ month: string; importedMovementId: number }>(
      pipe(
        tap(() => patchState(store, { isReconciliationApplying: true, reconciliationApplyResult: null })),
        concatMap(({ month, importedMovementId }) =>
          importApiService.unreconcile(importedMovementId).pipe(
            switchMap(() => importApiService.getReconciliation(month)),
            tap(reconciliation => patchState(store, { reconciliation, isReconciliationApplying: false })),
            catchError(() => {
              patchState(store, { isReconciliationApplying: false });
              return of(null);
            }),
          ),
        ),
      ),
    ),

    // ==================== IMPORTACIÓN (#232) ====================

    // exhaustMap: un segundo clic mientras se guarda no vuelve a importar
    importMyMoney: rxMethod<File>(
      pipe(
        tap(() => patchState(store, { isMyMoneyImporting: true, myMoneyImportError: null, myMoneyImport: null })),
        exhaustMap(file =>
          importApiService.importMyMoney(file).pipe(
            tap(myMoneyImport => patchState(store, { myMoneyImport, isMyMoneyImporting: false })),
            catchError(() => {
              patchState(store, { myMoneyImportError: 'Failed to import MyMoney export', isMyMoneyImporting: false });
              return of(null);
            }),
          ),
        ),
      ),
    ),

    // ==================== CATEGORÍAS ====================

    // Carga categorías y patrones juntos: la pantalla de mapeo muestra las dos cosas
    loadMappings: rxMethod<void>(
      pipe(
        tap(() => patchState(store, { isCategoryMappingsLoading: true, categoryMappingsError: null })),
        switchMap(() =>
          importApiService.getCategoryMappings().pipe(
            tap(categoryMappings => patchState(store, { categoryMappings, isCategoryMappingsLoading: false })),
            switchMap(() => importApiService.getDescriptionRules()),
            tap(descriptionRules => patchState(store, { descriptionRules })),
            catchError(() => {
              patchState(store, { categoryMappingsError: 'Failed to load MyMoney mappings', isCategoryMappingsLoading: false });
              return of(null);
            }),
          ),
        ),
      ),
    ),

    syncCategoryMappings: rxMethod<File>(
      pipe(
        tap(() => patchState(store, { isCategorySyncLoading: true, categorySync: null })),
        switchMap(file =>
          importApiService.syncCategoryMappings(file).pipe(
            tap(categorySync => patchState(store, {
              categorySync,
              categoryMappings: categorySync.mappings,
              isCategorySyncLoading: false,
            })),
            catchError(() => {
              patchState(store, { isCategorySyncLoading: false });
              return of(null);
            }),
          ),
        ),
      ),
    ),

    clearCategorySync: () => patchState(store, { categorySync: null }),

    // Cada fila se guarda sola al cambiar: mergeMap deja guardar varias a la vez
    updateCategoryMapping: rxMethod<{ id: number; request: UpdateMyMoneyCategoryMappingApiRequest }>(
      pipe(
        tap(({ id }) => patchState(store, { savingMappingIds: [...store.savingMappingIds(), id] })),
        mergeMap(({ id, request }) =>
          importApiService.updateCategoryMapping(id, request).pipe(
            tap(updated => patchState(store, {
              categoryMappings: store.categoryMappings().map(mapping => (mapping.id === updated.id ? updated : mapping)),
            })),
            catchError(() => of(null)),
            tap(() => patchState(store, { savingMappingIds: store.savingMappingIds().filter(savingId => savingId !== id) })),
          ),
        ),
      ),
    ),

    // Borra una categoría que ya no se usa (la api rechaza las que tienen movimientos o tope)
    deleteCategoryMapping: rxMethod<number>(
      pipe(
        tap(id => patchState(store, { savingMappingIds: [...store.savingMappingIds(), id] })),
        mergeMap(id =>
          importApiService.deleteCategoryMapping(id).pipe(
            tap(() => patchState(store, { categoryMappings: store.categoryMappings().filter(mapping => mapping.id !== id) })),
            catchError(() => of(null)),
            tap(() => patchState(store, { savingMappingIds: store.savingMappingIds().filter(savingId => savingId !== id) })),
          ),
        ),
      ),
    ),

    // ==================== DESCRIPCIONES ====================

    saveDescriptionRule: rxMethod<SaveDescriptionRuleParams>(
      pipe(
        tap(() => patchState(store, { isDescriptionRuleSaving: true })),
        concatMap(({ id, request, onSuccess }) =>
          (id === null ? importApiService.createDescriptionRule(request) : importApiService.updateDescriptionRule(id, request)).pipe(
            tap(saved => {
              const others = store.descriptionRules().filter(rule => rule.id !== saved.id);
              patchState(store, {
                descriptionRules: [...others, saved].sort((a, b) => a.pattern.localeCompare(b.pattern)),
                isDescriptionRuleSaving: false,
              });
              onSuccess?.();
            }),
            catchError(() => {
              patchState(store, { isDescriptionRuleSaving: false });
              return of(null);
            }),
          ),
        ),
      ),
    ),

    deleteDescriptionRule: rxMethod<number>(
      pipe(
        mergeMap(id =>
          importApiService.deleteDescriptionRule(id).pipe(
            tap(() => patchState(store, { descriptionRules: store.descriptionRules().filter(rule => rule.id !== id) })),
            catchError(() => of(null)),
          ),
        ),
      ),
    ),
  })),
);

export const useImportsStore = (): InstanceType<typeof ImportsStore> => inject(ImportsStore);
