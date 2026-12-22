import * as crypto from 'crypto';

// Servidor OAuth 2.1 del conector de Claude (#236): reglas sin base de datos, para poder probarlas.

// El access token vive poco: si se filtra sirve una hora, y revocar la conexión lo corta antes
export const OAUTH_ACCESS_TOKEN_SECONDS = 60 * 60;
// El código solo tiene que durar el ida y vuelta entre my-events y Claude
export const OAUTH_CODE_MINUTES = 5;
// Si Claude no usa el conector en 30 días tiene que volver a pedir permiso
export const OAUTH_REFRESH_TOKEN_DAYS = 30;
// Un solo permiso: leer. Las tools del MCP no escriben nada
export const OAUTH_SCOPE = 'read';

export const MCP_RESOURCE_PATH = '/api/mcp';
export const OAUTH_AUTHORIZE_PATH = '/api/oauth/authorize';
export const OAUTH_TOKEN_PATH = '/api/oauth/token';
export const OAUTH_REGISTER_PATH = '/api/oauth/register';
export const OAUTH_REVOKE_PATH = '/api/oauth/revoke';
// Pantalla de consentimiento del SPA
export const OAUTH_CONSENT_SPA_PATH = '/oauth/consent';

const MAX_REDIRECT_URIS = 10;
const MAX_CLIENT_NAME = 200;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
// RFC 7636: verifier y challenge usan solo estos caracteres; el challenge S256 tiene 43
const PKCE_PATTERN = /^[A-Za-z0-9\-._~]{43,128}$/;

export interface OAuthClientRegistration {
  clientName: string;
  redirectUris: string[];
}

// Parámetros de /authorize que viajan hasta la pantalla de consentimiento y vuelven al aprobar
export interface OAuthAuthorizeParams {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
  resource: string | null;
}

export class OAuthHelper {
  // Token aleatorio para códigos, refresh tokens y client_id: 256 bits en base64url
  static randomToken(): string {
    return crypto.randomBytes(32).toString('base64url');
  }

  // Clave propia para firmar los access tokens del MCP, derivada del secreto del API. Con la misma clave,
  // un token del MCP serviría para todo el API (el guard del API acepta cualquier JWT con email) y el JWT
  // del SPA serviría para el MCP.
  static accessTokenKey(apiSecret: string): Buffer {
    return Buffer.from(crypto.hkdfSync('sha256', apiSecret, '', 'my-events-mcp-access-token', 32));
  }

  // Las tablas OAuth guardan TIMESTAMP sin zona en UTC; Supabase lo devuelve sin "Z" y new Date() lo
  // leería en la hora local de la máquina
  static fromDbTimestamp(value: string): Date {
    return new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value}Z`);
  }

  static mcpResource(origin: string): string {
    return `${origin}${MCP_RESOURCE_PATH}`;
  }

  // https, o http solo a la propia máquina (Claude Code escucha en localhost para recibir el código).
  // Sin fragmento: el código viaja en la query.
  static isValidRedirectUri(value: unknown): value is string {
    if (typeof value !== 'string' || value.length > 2000) return false;
    try {
      const url = new URL(value);
      if (url.hash || url.username || url.password) return false;
      return url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname));
    } catch {
      return false;
    }
  }

  static isValidCodeChallenge(value: unknown): value is string {
    return typeof value === 'string' && PKCE_PATTERN.test(value);
  }

  // PKCE S256: el challenge que mandó Claude en /authorize tiene que ser el SHA-256 del verifier que manda en /token
  static verifyPkce(verifier: unknown, challenge: string): boolean {
    if (typeof verifier !== 'string' || !PKCE_PATTERN.test(verifier)) return false;
    const expected = Buffer.from(crypto.createHash('sha256').update(verifier).digest('base64url'));
    const actual = Buffer.from(challenge);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  }

  // Registro dinámico (RFC 7591). Solo clientes públicos con código + refresh; devuelve el error de la
  // especificación si algo no se puede aceptar.
  static parseRegistration(body: unknown): { registration: OAuthClientRegistration } | { error: string; description: string } {
    const invalid = (description: string) => ({ error: 'invalid_client_metadata', description });
    if (!body || typeof body !== 'object') return invalid('body must be a JSON object');
    const metadata = body as Record<string, unknown>;

    const redirectUris = metadata.redirect_uris;
    if (!Array.isArray(redirectUris) || !redirectUris.length || redirectUris.length > MAX_REDIRECT_URIS) {
      return { error: 'invalid_redirect_uri', description: `redirect_uris must have between 1 and ${MAX_REDIRECT_URIS} URIs` };
    }
    if (!redirectUris.every(uri => this.isValidRedirectUri(uri))) {
      return { error: 'invalid_redirect_uri', description: 'redirect_uris must be https, or http on localhost, without fragment' };
    }

    const authMethod = metadata.token_endpoint_auth_method;
    if (authMethod !== undefined && authMethod !== 'none') return invalid('only public clients are supported (token_endpoint_auth_method none)');

    const grantTypes = metadata.grant_types;
    if (grantTypes !== undefined && (!Array.isArray(grantTypes) || grantTypes.some(g => g !== 'authorization_code' && g !== 'refresh_token'))) {
      return invalid('grant_types must be authorization_code and refresh_token');
    }
    const responseTypes = metadata.response_types;
    if (responseTypes !== undefined && (!Array.isArray(responseTypes) || responseTypes.some(r => r !== 'code'))) {
      return invalid('response_types must be code');
    }

    const name = typeof metadata.client_name === 'string' ? metadata.client_name.trim().slice(0, MAX_CLIENT_NAME) : '';
    return { registration: { clientName: name || 'MCP client', redirectUris: [...new Set(redirectUris as string[])] } };
  }

  // Parámetros de /authorize (o de la pantalla de consentimiento). Lo que se comprueba contra la base
  // (cliente y redirect_uri registrada) lo hace el manager.
  static parseAuthorizeParams(query: URLSearchParams): { params: OAuthAuthorizeParams } | { error: string; description: string } {
    const invalid = (description: string) => ({ error: 'invalid_request', description });
    const clientId = query.get('client_id');
    const redirectUri = query.get('redirect_uri');
    if (!clientId) return invalid('client_id is required');
    if (!redirectUri || !this.isValidRedirectUri(redirectUri)) return invalid('redirect_uri is required');
    if (query.get('response_type') !== 'code') return { error: 'unsupported_response_type', description: 'response_type must be code' };
    if (query.get('code_challenge_method') !== 'S256') return invalid('code_challenge_method must be S256');
    const codeChallenge = query.get('code_challenge');
    if (!this.isValidCodeChallenge(codeChallenge)) return invalid('code_challenge is required (PKCE S256)');
    return { params: { clientId, redirectUri, codeChallenge, state: query.get('state'), resource: query.get('resource') } };
  }

  // Agrega parámetros a la redirect_uri del cliente sin perder los que ya trae
  static redirectUrl(redirectUri: string, params: Record<string, string | null | undefined>): string {
    const url = new URL(redirectUri);
    Object.entries(params).forEach(([key, value]) => {
      if (value !== null && value !== undefined) url.searchParams.set(key, value);
    });
    return url.toString();
  }

  // Metadata del servidor de autorización (RFC 8414)
  static authorizationServerMetadata(origin: string) {
    return {
      issuer: origin,
      authorization_endpoint: `${origin}${OAUTH_AUTHORIZE_PATH}`,
      token_endpoint: `${origin}${OAUTH_TOKEN_PATH}`,
      registration_endpoint: `${origin}${OAUTH_REGISTER_PATH}`,
      revocation_endpoint: `${origin}${OAUTH_REVOKE_PATH}`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      revocation_endpoint_auth_methods_supported: ['none'],
      scopes_supported: [OAUTH_SCOPE],
    };
  }
}
