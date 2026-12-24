// Respuesta de /token (RFC 6749 §5.1)
export interface OAuthTokenModel {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: string;
}
