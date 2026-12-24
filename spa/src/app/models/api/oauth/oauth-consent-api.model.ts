// Qué cliente pide acceso a my-events (conector de Claude, #236)
export interface OAuthConsentApiModel {
  clientName: string;
  // Host al que vuelve el usuario (p. ej. claude.ai)
  redirectHost: string;
}
