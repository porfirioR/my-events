import { CreateOAuthAuthorizationCodeAccessRequest } from './create-oauth-authorization-code-access-request';
import { OAuthAuthorizationCodeAccessModel } from './oauth-authorization-code-access.model';

export interface IOAuthAuthorizationCodeAccessService {
  create(request: CreateOAuthAuthorizationCodeAccessRequest): Promise<void>;
  // Marca el código como usado y lo devuelve solo si no estaba usado: dos canjes simultáneos no pueden
  // usar el mismo código
  consume(codeHash: string): Promise<OAuthAuthorizationCodeAccessModel | null>;
}
