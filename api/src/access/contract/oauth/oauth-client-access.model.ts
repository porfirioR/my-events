// Cliente registrado solo (registro dinámico): Claude web, escritorio, Claude Code...
export class OAuthClientAccessModel {
  constructor(
    public readonly id: number,
    // Identificador público que usa el cliente en /authorize y /token
    public readonly clientId: string,
    public readonly clientName: string,
    public readonly redirectUris: string[],
    public readonly dateCreated: Date,
  ) {}
}
