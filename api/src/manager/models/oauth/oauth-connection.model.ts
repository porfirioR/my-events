// Una aplicación conectada (#291): lo que muestra la página "Aplicaciones conectadas" del SPA
export class OAuthConnectionModel {
  constructor(
    public readonly id: number,
    public readonly clientName: string,
    // Host al que vuelve el cliente: localhost = Claude Code, claude.ai = web, escritorio y celular
    public readonly redirectHost: string,
    public readonly dateCreated: Date,
    public readonly lastUsedAt: Date | null,
  ) {}
}
