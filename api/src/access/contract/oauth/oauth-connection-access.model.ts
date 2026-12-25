// Conexión vigente de un usuario con los datos de su cliente, para "Aplicaciones conectadas" (#291)
export class OAuthConnectionAccessModel {
  constructor(
    public readonly id: number,
    public readonly clientName: string,
    public readonly redirectUris: string[],
    public readonly lastUsedAt: Date | null,
    public readonly dateCreated: Date,
  ) {}
}
