import { signalStore, withState, withMethods, patchState, withComputed } from '@ngrx/signals';
import { inject, computed } from '@angular/core';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { pipe, tap, switchMap, catchError, of } from 'rxjs';
import { AssetApiModel, SaveAssetApiRequest } from '../models/api/assets';
import { AssetApiService } from '../services/api/asset-api.service';
import { useLoadingStore } from './loading.store';
import { localToday } from './local-today';

// Bienes no financieros (#308): vehículos, inmuebles y otros
export interface AssetsState {
  assets: AssetApiModel[];
  error: string | null;
  isAssetsLoaded: boolean;
}

const initialState: AssetsState = {
  assets: [],
  error: null,
  isAssetsLoaded: false,
};

export const AssetsStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),

  withComputed((store) => ({
    hasError: computed(() => !!store.error()),

    needsLoadingAssets: computed(() => !store.isAssetsLoaded() && !store.error()),

    assetsById: computed(() => new Map(store.assets().map(a => [a.id, a]))),

    // Primero los que siguen siendo míos (por valor), después los vendidos
    sortedAssets: computed(() => [...store.assets()].sort((a, b) =>
      Number(!!a.soldDate) - Number(!!b.soldDate) || b.value - a.value || a.name.localeCompare(b.name)
    )),
  })),

  withMethods((store,
    assetApiService = inject(AssetApiService),
    loadingStore = useLoadingStore(),
  ) => ({
    // Siempre va a la api: el valor de hoy cambia con el paso del tiempo (depreciación)
    loadAssets: rxMethod<void>(
      pipe(
        switchMap(() => assetApiService.getAll(localToday()).pipe(
          tap(assets => patchState(store, { assets, isAssetsLoaded: true, error: null })),
          catchError(() => {
            patchState(store, { error: 'Failed to load assets' });
            return of(null);
          }),
        ))
      )
    ),

    createAsset: (request: SaveAssetApiRequest) => {
      loadingStore.setLoading();
      patchState(store, { error: null });
      return assetApiService.create(request, localToday()).pipe(
        tap(asset => {
          patchState(store, { assets: [...store.assets(), asset] });
          loadingStore.setLoadingSuccess();
        }),
        catchError(error => {
          loadingStore.setLoadingSuccess();
          throw error;
        }),
      );
    },

    updateAsset: (id: number, request: SaveAssetApiRequest) => {
      loadingStore.setLoading();
      patchState(store, { error: null });
      return assetApiService.update(id, request, localToday()).pipe(
        tap(asset => {
          patchState(store, { assets: store.assets().map(a => a.id === id ? asset : a) });
          loadingStore.setLoadingSuccess();
        }),
        catchError(error => {
          loadingStore.setLoadingSuccess();
          throw error;
        }),
      );
    },

    deleteAsset: rxMethod<number>(
      pipe(
        tap(() => { loadingStore.setLoading(); }),
        switchMap(id => assetApiService.delete(id).pipe(
          tap(() => {
            patchState(store, { assets: store.assets().filter(a => a.id !== id) });
            loadingStore.setLoadingSuccess();
          }),
          catchError(() => { patchState(store, { error: 'Failed to delete asset' }); loadingStore.setLoadingFailed(); return of(null); }),
        ))
      )
    ),

    clearAll: () => patchState(store, initialState),
  }))
);

export const useAssetsStore = (): InstanceType<typeof AssetsStore> => inject(AssetsStore);
