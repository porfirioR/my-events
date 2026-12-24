import { OAuthClientAccessModel } from './oauth-client-access.model';

export interface IOAuthClientAccessService {
  create(clientId: string, clientName: string, redirectUris: string[]): Promise<OAuthClientAccessModel>;
  getByClientId(clientId: string): Promise<OAuthClientAccessModel | null>;
}
