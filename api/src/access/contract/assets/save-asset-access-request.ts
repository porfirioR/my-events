// Datos de un bien para crearlo (id null) o actualizarlo (#308)
export class SaveAssetAccessRequest {
  constructor(
    public readonly id: number | null,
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
