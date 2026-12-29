// Bien no financiero con su valor de hoy (#308)
export class AssetModel {
  constructor(
    public readonly id: number,
    public readonly currencyId: number,
    public readonly name: string,
    public readonly assetType: number,
    public readonly purchaseDate: string,
    public readonly purchasePrice: number,
    public readonly valuationMethod: number,
    // Valor estimado cargado a mano (solo método manual)
    public readonly currentValue: number | null,
    public readonly annualDepreciationPercentage: number | null,
    public readonly soldDate: string | null,
    public readonly salePrice: number | null,
    public readonly notes: string | null,
    // Lo que vale hoy y suma al patrimonio; vendido: 0
    public readonly value: number,
    // Valor de hoy (o de venta) menos el precio de compra: negativo si se depreció
    public readonly valueChange: number,
  ) {}
}
