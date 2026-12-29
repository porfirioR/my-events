// Bien no financiero con su valor de hoy (#308). Fechas 'YYYY-MM-DD'
export interface AssetApiModel {
  id: number;
  currencyId: number;
  name: string;
  assetType: number;
  purchaseDate: string;
  purchasePrice: number;
  valuationMethod: number;
  currentValue: number | null;
  annualDepreciationPercentage: number | null;
  soldDate: string | null;
  salePrice: number | null;
  notes: string | null;
  // Lo que vale hoy y suma al patrimonio (0 si se vendió)
  value: number;
  // Valor de hoy (o de venta) menos el precio de compra
  valueChange: number;
}
