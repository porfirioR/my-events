// Cómo se calcula el valor de un bien (#308)
export enum AssetValuationMethod {
  Manual = 1,       // valor estimado que el usuario carga y actualiza
  Depreciation = 2, // % anual sobre el precio de compra, desde la fecha de compra
}
