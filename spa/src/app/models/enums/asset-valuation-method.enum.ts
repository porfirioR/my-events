// Cómo se calcula el valor de un bien (#308)
export enum AssetValuationMethod {
  Manual = 1,       // valor estimado que se actualiza a mano
  Depreciation = 2, // % anual sobre el precio de compra
}

export const AssetValuationMethodLabels: Record<AssetValuationMethod, string> = {
  [AssetValuationMethod.Manual]: 'upsertAsset.methodManual',
  [AssetValuationMethod.Depreciation]: 'upsertAsset.methodDepreciation',
};
