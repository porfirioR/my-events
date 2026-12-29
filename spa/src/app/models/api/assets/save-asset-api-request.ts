// Crear o editar un bien (#308)
export class SaveAssetApiRequest {
  constructor(
    public currencyId: number,
    public name: string,
    public assetType: number,
    public purchaseDate: string,
    public purchasePrice: number,
    public valuationMethod: number,
    public currentValue: number | null,
    public annualDepreciationPercentage: number | null,
    public soldDate: string | null,
    public salePrice: number | null,
    public notes: string | null,
  ) {}
}
