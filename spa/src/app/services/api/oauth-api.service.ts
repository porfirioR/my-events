import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { OAuthConsentApiModel, OAuthConsentDecisionApiModel, OAuthConsentDecisionApiRequest } from '../../models/api/oauth';

// Pantalla de consentimiento del conector de Claude (#236)
@Injectable({ providedIn: 'root' })
export class OAuthApiService {
  private readonly section = 'oauth';

  constructor(private readonly httpClient: HttpClient) {}

  // query: la query string de la pantalla, sin el "?"
  getConsent = (query: string): Observable<OAuthConsentApiModel> =>
    this.httpClient.get<OAuthConsentApiModel>(`${this.section}/consent?${query}`);

  decideConsent = (request: OAuthConsentDecisionApiRequest): Observable<OAuthConsentDecisionApiModel> =>
    this.httpClient.post<OAuthConsentDecisionApiModel>(`${this.section}/consent`, request);
}
