import { Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { OAuthInMemoryStore } from '../../../test/fakes/oauth-in-memory';
import { OAuthError } from '../models/oauth';
import { OAuthManagerService } from './oauth-manager.service';
import { UserManagerService } from './user-manager.service';

const API_SECRET = 'api-secret';
const ORIGIN = 'https://mcp.example.com';
const RESOURCE = `${ORIGIN}/api/mcp`;
const SPA = 'https://spa.example.com';
const REDIRECT = 'https://claude.ai/api/mcp/auth_callback';
const VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

const users: Record<number, { id: number; email: string }> = {
  10: { id: 10, email: 'ana@test.com' },
  20: { id: 20, email: 'beto@test.com' },
};

describe('OAuthManagerService', () => {
  let store: OAuthInMemoryStore;
  let manager: OAuthManagerService;

  beforeAll(() => Logger.overrideLogger(false));

  beforeEach(() => {
    store = new OAuthInMemoryStore();
    const config = { get: (key: string) => ({ JWT_TOKEN: API_SECRET, URL: SPA } as Record<string, string>)[key] } as unknown as ConfigService;
    const userManager = { getUserById: async (id: number) => users[id] ?? null } as unknown as UserManagerService;
    manager = new OAuthManagerService(store.clientAccess, store.codeAccess, store.grantAccess, userManager, config);
  });

  const register = async (redirect = REDIRECT) => (await manager.register({ client_name: 'Claude', redirect_uris: [redirect] })).client_id;

  const authorizeQuery = (clientId: string, overrides: Record<string, string | null> = {}) => {
    const values: Record<string, string | null> = {
      client_id: clientId,
      redirect_uri: REDIRECT,
      response_type: 'code',
      code_challenge: CHALLENGE,
      code_challenge_method: 'S256',
      state: 'st-1',
      resource: RESOURCE,
      ...overrides,
    };
    const query = new URLSearchParams();
    Object.entries(values).forEach(([key, value]) => value !== null && query.set(key, value));
    return query;
  };

  const approve = async (clientId: string, userId = 10, overrides: Record<string, string | null> = {}) => {
    const url = new URL(await manager.decideConsent(userId, authorizeQuery(clientId, overrides), true));
    expect(url.searchParams.get('state')).toBe(overrides.state === undefined ? 'st-1' : overrides.state);
    return url.searchParams.get('code')!;
  };

  const exchange = (clientId: string, code: string, overrides: Record<string, string> = {}) =>
    manager.token(new URLSearchParams({
      grant_type: 'authorization_code', code, client_id: clientId, redirect_uri: REDIRECT, code_verifier: VERIFIER, resource: RESOURCE, ...overrides,
    }), ORIGIN);

  const refresh = (clientId: string, refreshToken: string) =>
    manager.token(new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId }), ORIGIN);

  const expectOAuthError = async (promise: Promise<unknown>, error: string) => {
    await expect(promise).rejects.toBeInstanceOf(OAuthError);
    await expect(promise).rejects.toMatchObject({ error });
  };

  describe('authorize', () => {
    it('sends the user to the consent screen of the SPA with the same parameters', async () => {
      const clientId = await register();
      const url = new URL(await manager.authorize(authorizeQuery(clientId), ORIGIN));

      expect(`${url.origin}${url.pathname}`).toBe(`${SPA}/oauth/consent`);
      expect(url.searchParams.get('client_id')).toBe(clientId);
      expect(url.searchParams.get('code_challenge')).toBe(CHALLENGE);
      expect(url.searchParams.get('state')).toBe('st-1');
    });

    it('does not redirect when the client or the redirect URI are unknown', async () => {
      const clientId = await register();
      await expectOAuthError(manager.authorize(authorizeQuery('unknown'), ORIGIN), 'invalid_client');
      await expectOAuthError(manager.authorize(authorizeQuery(clientId, { redirect_uri: 'https://evil.example.com/cb' }), ORIGIN), 'invalid_request');
    });

    it('requires PKCE S256', async () => {
      const clientId = await register();
      await expectOAuthError(manager.authorize(authorizeQuery(clientId, { code_challenge_method: 'plain' }), ORIGIN), 'invalid_request');
      await expectOAuthError(manager.authorize(authorizeQuery(clientId, { code_challenge: null }), ORIGIN), 'invalid_request');
    });

    it('returns invalid_target to the client when the resource is not this MCP', async () => {
      const clientId = await register();
      const url = new URL(await manager.authorize(authorizeQuery(clientId, { resource: 'https://other.example.com/api/mcp' }), ORIGIN));

      expect(url.toString().startsWith(REDIRECT)).toBe(true);
      expect(url.searchParams.get('error')).toBe('invalid_target');
      expect(url.searchParams.get('state')).toBe('st-1');
    });
  });

  describe('consent', () => {
    it('tells the screen which client asks and where the user goes back', async () => {
      const clientId = await register();
      expect(await manager.getConsent(authorizeQuery(clientId))).toEqual({ clientName: 'Claude', redirectHost: 'claude.ai' });
    });

    it('cancel goes back to the client with access_denied and without code', async () => {
      const clientId = await register();
      const url = new URL(await manager.decideConsent(10, authorizeQuery(clientId), false));

      expect(url.searchParams.get('error')).toBe('access_denied');
      expect(url.searchParams.get('state')).toBe('st-1');
      expect(url.searchParams.has('code')).toBe(false);
      expect(store.codes).toHaveLength(0);
    });

    it('stores only the hash of the code', async () => {
      const clientId = await register();
      const code = await approve(clientId);

      expect(store.codes).toHaveLength(1);
      expect(store.codes[0].codeHash).not.toBe(code);
    });
  });

  describe('authorization_code', () => {
    it('exchanges the code for tokens that open the MCP for that user', async () => {
      const clientId = await register();
      const tokens = await exchange(clientId, await approve(clientId));

      expect(tokens).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'read' });
      expect(await manager.authenticate(`Bearer ${tokens.access_token}`, ORIGIN)).toEqual({ id: 10, email: 'ana@test.com', grantId: store.grants[0].id });
    });

    it('a code works only once, even after a failed attempt', async () => {
      const clientId = await register();
      const code = await approve(clientId);

      await expectOAuthError(exchange(clientId, code, { code_verifier: 'x'.repeat(43) }), 'invalid_grant');
      await expectOAuthError(exchange(clientId, code), 'invalid_grant');
      expect(store.grants).toHaveLength(0);
    });

    it('rejects a reused code', async () => {
      const clientId = await register();
      const code = await approve(clientId);
      await exchange(clientId, code);

      await expectOAuthError(exchange(clientId, code), 'invalid_grant');
      expect(store.grants).toHaveLength(1);
    });

    it('rejects an expired code', async () => {
      const clientId = await register();
      const code = await approve(clientId);
      store.codes[0].expiresAt = new Date(Date.now() - 1000);

      await expectOAuthError(exchange(clientId, code), 'invalid_grant');
    });

    it('rejects another redirect URI, another client or a wrong PKCE verifier', async () => {
      const clientId = await register();
      const otherClient = await register();

      await expectOAuthError(exchange(clientId, await approve(clientId), { redirect_uri: 'https://claude.ai/other' }), 'invalid_grant');
      await expectOAuthError(exchange(otherClient, await approve(clientId)), 'invalid_grant');
      await expectOAuthError(exchange(clientId, await approve(clientId), { code_verifier: VERIFIER.replace('d', 'e') }), 'invalid_grant');
      await expectOAuthError(exchange(clientId, await approve(clientId), { resource: 'https://other.example.com/api/mcp' }), 'invalid_target');
    });

    it('rejects an unknown grant type', async () => {
      await expectOAuthError(manager.token(new URLSearchParams({ grant_type: 'password' }), ORIGIN), 'unsupported_grant_type');
    });
  });

  describe('refresh_token', () => {
    it('rotates the refresh token and keeps the same connection', async () => {
      const clientId = await register();
      const first = await exchange(clientId, await approve(clientId));
      const second = await refresh(clientId, first.refresh_token);

      expect(second.refresh_token).not.toBe(first.refresh_token);
      expect(store.grants).toHaveLength(1);
      expect(await manager.authenticate(`Bearer ${second.access_token}`, ORIGIN)).toMatchObject({ id: 10 });
    });

    it('a reused refresh token revokes the whole connection', async () => {
      const clientId = await register();
      const first = await exchange(clientId, await approve(clientId));
      const second = await refresh(clientId, first.refresh_token);

      await expectOAuthError(refresh(clientId, first.refresh_token), 'invalid_grant');
      expect(store.grants[0].revokedAt).not.toBeNull();
      expect(await manager.authenticate(`Bearer ${second.access_token}`, ORIGIN)).toBeNull();
      await expectOAuthError(refresh(clientId, second.refresh_token), 'invalid_grant');
    });

    it('rejects an expired refresh token or one of another client', async () => {
      const clientId = await register();
      const otherClient = await register();
      const tokens = await exchange(clientId, await approve(clientId));
      await expectOAuthError(refresh(otherClient, tokens.refresh_token), 'invalid_grant');

      const fresh = await exchange(clientId, await approve(clientId));
      store.refreshTokens.find(t => !t.usedAt && t.grantId === store.grants[1].id)!.expiresAt = new Date(Date.now() - 1000);
      await expectOAuthError(refresh(clientId, fresh.refresh_token), 'invalid_grant');
    });
  });

  describe('revoke and authenticate', () => {
    it('revoking the refresh token cuts the access token at once', async () => {
      const clientId = await register();
      const tokens = await exchange(clientId, await approve(clientId));

      await manager.revoke(new URLSearchParams({ token: tokens.refresh_token }), ORIGIN);
      expect(await manager.authenticate(`Bearer ${tokens.access_token}`, ORIGIN)).toBeNull();
      await expectOAuthError(refresh(clientId, tokens.refresh_token), 'invalid_grant');
    });

    it('revoking an unknown token answers fine without revealing anything', async () => {
      await expect(manager.revoke(new URLSearchParams({ token: 'nope' }), ORIGIN)).resolves.toBeUndefined();
    });

    it('each user only gets their own connection', async () => {
      const clientId = await register();
      const ana = await exchange(clientId, await approve(clientId, 10));
      const beto = await exchange(clientId, await approve(clientId, 20));

      expect(await manager.authenticate(`Bearer ${ana.access_token}`, ORIGIN)).toMatchObject({ id: 10, email: 'ana@test.com' });
      expect(await manager.authenticate(`Bearer ${beto.access_token}`, ORIGIN)).toMatchObject({ id: 20, email: 'beto@test.com' });
    });

    it('the SPA JWT does not open the MCP, and the MCP token does not open the API', async () => {
      const spaJwt = await new JwtService().signAsync({ id: 10, email: 'ana@test.com' }, { secret: API_SECRET });
      expect(await manager.authenticate(`Bearer ${spaJwt}`, ORIGIN)).toBeNull();

      const clientId = await register();
      const tokens = await exchange(clientId, await approve(clientId));
      // Lo mismo que hace PrivateEndpointGuard del API con el secreto del API
      await expect(new JwtService().verifyAsync(tokens.access_token, { secret: API_SECRET })).rejects.toThrow();
    });

    it('a token issued for another MCP origin is not accepted', async () => {
      const clientId = await register();
      const tokens = await exchange(clientId, await approve(clientId));

      expect(await manager.authenticate(`Bearer ${tokens.access_token}`, 'https://other.example.com')).toBeNull();
      expect(await manager.authenticate(tokens.access_token, ORIGIN)).toBeNull();
      expect(await manager.authenticate(undefined, ORIGIN)).toBeNull();
    });
  });

  describe('connected apps', () => {
    const CLAUDE_CODE_REDIRECT = 'http://localhost:33418/callback';

    it('lists the active connections of the user, most recently used first, with the redirect host', async () => {
      const web = await register();
      const code = (await manager.register({ client_name: 'Claude Code', redirect_uris: [CLAUDE_CODE_REDIRECT] })).client_id;
      await exchange(web, await approve(web));
      await manager.decideConsent(10, authorizeQuery(code, { redirect_uri: CLAUDE_CODE_REDIRECT }), true);
      store.grants.push({ id: 900, userId: 10, clientId: store.clients[1].id, lastUsedAt: new Date(Date.now() + 1000), revokedAt: null, dateCreated: new Date() });

      const connections = await manager.getConnections(10);

      expect(connections.map(c => [c.id, c.clientName, c.redirectHost])).toEqual([
        [900, 'Claude Code', 'localhost'],
        [store.grants[0].id, 'Claude', 'claude.ai'],
      ]);
    });

    it('hides revoked connections, connections of other users and connections whose refresh token already expired', async () => {
      const clientId = await register();
      await exchange(clientId, await approve(clientId, 10));
      await exchange(clientId, await approve(clientId, 20));
      const old = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
      store.grants.push({ id: 901, userId: 10, clientId: store.clients[0].id, lastUsedAt: old, revokedAt: null, dateCreated: old });
      store.grants.push({ id: 902, userId: 10, clientId: store.clients[0].id, lastUsedAt: new Date(), revokedAt: new Date(), dateCreated: new Date() });

      expect((await manager.getConnections(10)).map(c => c.id)).toEqual([store.grants[0].id]);
    });

    it('revoking a connection cuts its MCP access and its refresh at once, without touching the others', async () => {
      const clientId = await register();
      const first = await exchange(clientId, await approve(clientId));
      const second = await exchange(clientId, await approve(clientId));
      const [firstGrant, secondGrant] = store.grants;

      await manager.revokeConnection(10, firstGrant.id);

      expect(await manager.authenticate(`Bearer ${first.access_token}`, ORIGIN)).toBeNull();
      await expectOAuthError(refresh(clientId, first.refresh_token), 'invalid_grant');
      expect(await manager.authenticate(`Bearer ${second.access_token}`, ORIGIN)).toMatchObject({ id: 10, grantId: secondGrant.id });
      expect((await manager.getConnections(10)).map(c => c.id)).toEqual([secondGrant.id]);
    });

    it('a user cannot revoke a connection of another user, nor one that does not exist or is already revoked', async () => {
      const clientId = await register();
      const beto = await exchange(clientId, await approve(clientId, 20));
      const betoGrant = store.grants[0];

      await expect(manager.revokeConnection(10, betoGrant.id)).rejects.toBeInstanceOf(NotFoundException);
      await expect(manager.revokeConnection(10, 12345)).rejects.toBeInstanceOf(NotFoundException);
      expect(await manager.authenticate(`Bearer ${beto.access_token}`, ORIGIN)).toMatchObject({ id: 20 });

      await manager.revokeConnection(20, betoGrant.id);
      await expect(manager.revokeConnection(20, betoGrant.id)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  it('registers public clients only', async () => {
    await expectOAuthError(manager.register({ redirect_uris: [REDIRECT], token_endpoint_auth_method: 'client_secret_post' }), 'invalid_client_metadata');
    await expectOAuthError(manager.register({ redirect_uris: ['http://evil.example.com/cb'] }), 'invalid_redirect_uri');
  });
});
