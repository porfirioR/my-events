import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { OAuthConnectionApiModel, OAuthConsentApiModel, OAuthConsentDecisionApiModel, OAuthConsentDecisionApiRequest } from '../../models/api/oauth';

// Conector de Claude: pantalla de consentimiento (#236) y aplicaciones conectadas (#291)
@Injectable({ providedIn: 'root' })
export class OAuthApiService {
  private readonly section = 'oauth';

  constructor(private readonly httpClient: HttpClient) {}

  // query: la query string de la pantalla, sin el "?"
  getConsent = (query: string): Observable<OAuthConsentApiModel> =>
    this.httpClient.get<OAuthConsentApiModel>(`${this.section}/consent?${query}`);

  decideConsent = (request: OAuthConsentDecisionApiRequest): Observable<OAuthConsentDecisionApiModel> =>
    this.httpClient.post<OAuthConsentDecisionApiModel>(`${this.section}/consent`, request);

  getConnections = (): Observable<OAuthConnectionApiModel[]> =>
    this.httpClient.get<OAuthConnectionApiModel[]>(`${this.section}/connections`);

  revokeConnection = (id: number): Observable<void> =>
    this.httpClient.delete<void>(`${this.section}/connections/${id}`);
}
