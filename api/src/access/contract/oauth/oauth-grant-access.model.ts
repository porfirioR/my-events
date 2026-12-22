// Conexión de un usuario con un cliente
export class OAuthGrantAccessModel {
  constructor(
    public readonly id: number,
    public readonly userId: number,
    public readonly clientId: number,
    public readonly lastUsedAt: Date | null,
    public readonly revokedAt: Date | null,
    public readonly dateCreated: Date,
  ) {}
}
