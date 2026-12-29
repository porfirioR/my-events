export class AccountAccessModel {
  constructor(
    public readonly id: number,
    public readonly userId: number,
    public readonly institutionId: number,
    public readonly currencyId: number,
    public readonly name: string,
    public readonly type: number,
    public readonly isActive: boolean,
    public readonly notes: string | null,
    // Desde cuándo está retenida en una entidad intervenida (#316, 'YYYY-MM-DD'); null = no retenida
    public readonly frozenSince: string | null = null,
  ) {}
}
