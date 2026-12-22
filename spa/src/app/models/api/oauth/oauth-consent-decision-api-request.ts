export class OAuthConsentDecisionApiRequest {
  constructor(
    // La query de /oauth/consent tal cual llegó desde /authorize
    public readonly query: string,
    public readonly approved: boolean,
  ) {}
}
