export class OAuthAuthorizationCodeAccessModel {
  constructor(
    public readonly id: number,
    // id interno del cliente (oauthclients.id)
    public readonly clientId: number,
    public readonly userId: number,
    public readonly redirectUri: string,
    public readonly codeChallenge: string,
    public readonly resource: string | null,
    public readonly expiresAt: Date,
  ) {}
}
