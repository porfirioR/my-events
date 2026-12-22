// Lo que muestra la pantalla de consentimiento del SPA
export class OAuthConsentModel {
  constructor(
    public readonly clientName: string,
    // Host al que vuelve el usuario (p. ej. claude.ai), para que sepa a dónde va el acceso
    public readonly redirectHost: string,
  ) {}
}
