// Bien no financiero (#308). Fechas 'YYYY-MM-DD'; montos ya convertidos a número.
export class AssetAccessModel {
  constructor(
    public readonly id: number,
    public readonly userId: number,
    public readonly currencyId: number,
    public readonly name: string,
    public readonly assetType: number,
    public readonly purchaseDate: string,
    public readonly purchasePrice: number,
    public readonly valuationMethod: number,
    public readonly currentValue: number | null,
    public readonly annualDepreciationPercentage: number | null,
    public readonly soldDate: string | null,
    public readonly salePrice: number | null,
    public readonly notes: string | null,
  ) {}
}
