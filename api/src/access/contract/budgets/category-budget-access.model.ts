// Tope mensual de una categoría de MyMoney (#309). source 1 = cargado en my-events, 2 = traído de MyMoney.
// validFrom 'YYYY-MM-01'; amount null solo en my-events (= volver a usar el de MyMoney); 0 = sin tope.
export class CategoryBudgetAccessModel {
  constructor(
    public readonly id: number,
    public readonly userId: number,
    public readonly categoryExternalId: string,
    public readonly source: number,
    public readonly validFrom: string,
    public readonly amount: number | null,
  ) {}
}
