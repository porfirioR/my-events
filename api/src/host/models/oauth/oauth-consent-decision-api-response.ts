// A dónde manda el SPA al usuario: la redirect_uri del cliente con el código (o con access_denied)
export class OAuthConsentDecisionApiResponse {
  constructor(public readonly redirectUrl: string) {}
}
