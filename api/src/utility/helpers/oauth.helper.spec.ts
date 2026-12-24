import * as crypto from 'crypto';
import { OAuthHelper } from './oauth.helper';

const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
// RFC 7636, apéndice B
const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

const authorizeQuery = (overrides: Record<string, string | null> = {}) => {
  const values: Record<string, string | null> = {
    client_id: 'client-1',
    redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'xyz',
    resource: 'https://mcp.example.com/api/mcp',
    ...overrides,
  };
  const query = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => value !== null && query.set(key, value));
  return query;
};

describe('OAuthHelper', () => {
  it('verifies PKCE S256 with the RFC 7636 example and rejects anything else', () => {
    expect(OAuthHelper.verifyPkce(verifier, challenge)).toBe(true);
    expect(OAuthHelper.verifyPkce(verifier.replace('d', 'e'), challenge)).toBe(false);
    expect(OAuthHelper.verifyPkce(undefined, challenge)).toBe(false);
    expect(OAuthHelper.verifyPkce('short', challenge)).toBe(false);
    // El verifier no puede ser el challenge mismo (eso sería el método plain)
    expect(OAuthHelper.verifyPkce(challenge, challenge)).toBe(false);
  });

  it('accepts https and loopback http redirect URIs only', () => {
    expect(OAuthHelper.isValidRedirectUri('https://claude.ai/api/mcp/auth_callback')).toBe(true);
    expect(OAuthHelper.isValidRedirectUri('http://localhost:53682/callback')).toBe(true);
    expect(OAuthHelper.isValidRedirectUri('http://127.0.0.1:8080/callback')).toBe(true);
    expect(OAuthHelper.isValidRedirectUri('http://evil.example.com/callback')).toBe(false);
    expect(OAuthHelper.isValidRedirectUri('https://claude.ai/callback#fragment')).toBe(false);
    expect(OAuthHelper.isValidRedirectUri('https://user:pass@claude.ai/callback')).toBe(false);
    expect(OAuthHelper.isValidRedirectUri('javascript:alert(1)')).toBe(false);
    expect(OAuthHelper.isValidRedirectUri('not a url')).toBe(false);
    expect(OAuthHelper.isValidRedirectUri(42)).toBe(false);
  });

  it('derives an access token key different from the API secret, always the same for the same secret', () => {
    const key = OAuthHelper.accessTokenKey('api-secret');
    expect(key).toHaveLength(32);
    expect(key.equals(OAuthHelper.accessTokenKey('api-secret'))).toBe(true);
    expect(key.equals(OAuthHelper.accessTokenKey('other-secret'))).toBe(false);
    expect(key.toString()).not.toContain('api-secret');
  });

  it('generates random URL-safe tokens', () => {
    const token = OAuthHelper.randomToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(OAuthHelper.randomToken()).not.toBe(token);
  });

  describe('parseRegistration', () => {
    it('accepts a public client and removes duplicated redirect URIs', () => {
      const result = OAuthHelper.parseRegistration({
        client_name: '  Claude  ',
        redirect_uris: ['https://claude.ai/api/mcp/auth_callback', 'https://claude.ai/api/mcp/auth_callback'],
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
      });
      expect(result).toEqual({ registration: { clientName: 'Claude', redirectUris: ['https://claude.ai/api/mcp/auth_callback'] } });
    });

    it('names a client without name', () => {
      expect(OAuthHelper.parseRegistration({ redirect_uris: ['http://localhost:3000/cb'] }))
        .toEqual({ registration: { clientName: 'MCP client', redirectUris: ['http://localhost:3000/cb'] } });
    });

    it('rejects confidential clients, other grants and invalid redirect URIs', () => {
      const uris = { redirect_uris: ['https://claude.ai/cb'] };
      expect(OAuthHelper.parseRegistration({ ...uris, token_endpoint_auth_method: 'client_secret_basic' })).toMatchObject({ error: 'invalid_client_metadata' });
      expect(OAuthHelper.parseRegistration({ ...uris, grant_types: ['client_credentials'] })).toMatchObject({ error: 'invalid_client_metadata' });
      expect(OAuthHelper.parseRegistration({ ...uris, response_types: ['token'] })).toMatchObject({ error: 'invalid_client_metadata' });
      expect(OAuthHelper.parseRegistration({ redirect_uris: ['http://evil.example.com/cb'] })).toMatchObject({ error: 'invalid_redirect_uri' });
      expect(OAuthHelper.parseRegistration({ redirect_uris: [] })).toMatchObject({ error: 'invalid_redirect_uri' });
      expect(OAuthHelper.parseRegistration(null)).toMatchObject({ error: 'invalid_client_metadata' });
    });
  });

  describe('parseAuthorizeParams', () => {
    it('reads a valid request', () => {
      expect(OAuthHelper.parseAuthorizeParams(authorizeQuery())).toEqual({
        params: {
          clientId: 'client-1',
          redirectUri: 'https://claude.ai/api/mcp/auth_callback',
          codeChallenge: challenge,
          state: 'xyz',
          resource: 'https://mcp.example.com/api/mcp',
        },
      });
    });

    it('requires PKCE S256 and the code flow', () => {
      expect(OAuthHelper.parseAuthorizeParams(authorizeQuery({ code_challenge_method: 'plain' }))).toMatchObject({ error: 'invalid_request' });
      expect(OAuthHelper.parseAuthorizeParams(authorizeQuery({ code_challenge: null }))).toMatchObject({ error: 'invalid_request' });
      expect(OAuthHelper.parseAuthorizeParams(authorizeQuery({ response_type: 'token' }))).toMatchObject({ error: 'unsupported_response_type' });
      expect(OAuthHelper.parseAuthorizeParams(authorizeQuery({ client_id: null }))).toMatchObject({ error: 'invalid_request' });
      expect(OAuthHelper.parseAuthorizeParams(authorizeQuery({ redirect_uri: 'http://evil.example.com/cb' }))).toMatchObject({ error: 'invalid_request' });
    });
  });

  it('adds parameters to the redirect URI keeping the ones it has', () => {
    const url = new URL(OAuthHelper.redirectUrl('https://claude.ai/cb?x=1', { code: 'abc', state: 'st', iss: null }));
    expect(url.searchParams.get('x')).toBe('1');
    expect(url.searchParams.get('code')).toBe('abc');
    expect(url.searchParams.get('state')).toBe('st');
    expect(url.searchParams.has('iss')).toBe(false);
  });

  it('publishes the authorization server metadata of the origin', () => {
    const metadata = OAuthHelper.authorizationServerMetadata('https://mcp.example.com');
    expect(metadata.issuer).toBe('https://mcp.example.com');
    expect(metadata.token_endpoint).toBe('https://mcp.example.com/api/oauth/token');
    expect(metadata.code_challenge_methods_supported).toEqual(['S256']);
    expect(metadata.token_endpoint_auth_methods_supported).toEqual(['none']);
  });

  it('builds the resource of the MCP endpoint', () => {
    expect(OAuthHelper.mcpResource('https://mcp.example.com')).toBe('https://mcp.example.com/api/mcp');
    expect(crypto.createHash('sha256').update(verifier).digest('base64url')).toBe(challenge);
  });
});
