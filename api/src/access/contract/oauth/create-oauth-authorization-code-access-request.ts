export class CreateOAuthAuthorizationCodeAccessRequest {
  constructor(
    public readonly codeHash: string,
    public readonly clientId: number,
    public readonly userId: number,
    public readonly redirectUri: string,
    public readonly codeChallenge: string,
    public readonly resource: string | null,
    public readonly expiresAt: Date,
  ) {}
}
