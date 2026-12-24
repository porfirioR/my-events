import { OAuthGrantAccessModel } from './oauth-grant-access.model';
import { OAuthRefreshTokenAccessModel } from './oauth-refresh-token-access.model';

export interface IOAuthGrantAccessService {
  create(userId: number, clientId: number): Promise<OAuthGrantAccessModel>;
  getById(id: number): Promise<OAuthGrantAccessModel | null>;
  touch(id: number): Promise<void>;
  revoke(id: number): Promise<void>;
  createRefreshToken(grantId: number, tokenHash: string, expiresAt: Date): Promise<void>;
  // Igual que el código: lo marca usado y lo devuelve solo si no estaba usado
  consumeRefreshToken(tokenHash: string): Promise<OAuthRefreshTokenAccessModel | null>;
  // Para distinguir un refresh desconocido de uno ya usado (reuso → se revoca la conexión)
  getRefreshToken(tokenHash: string): Promise<OAuthRefreshTokenAccessModel | null>;
}
