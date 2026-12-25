// Aplicación conectada a my-events por el conector de Claude (#291)
export interface OAuthConnectionApiModel {
  id: number;
  clientName: string;
  // Host al que vuelve el cliente: localhost = Claude Code, claude.ai = web, escritorio y celular
  redirectHost: string;
  dateCreated: string;
  lastUsedAt: string | null;
}
