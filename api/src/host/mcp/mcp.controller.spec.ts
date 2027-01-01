import { INestApplication, Logger, Module, RequestMethod } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { OAuthInMemoryStore } from '../../../test/fakes/oauth-in-memory';
import { UserManagerService } from '../../manager/services';
import { McpManagerService } from '../../manager/services/mcp-manager.service';
import { OAuthManagerService } from '../../manager/services/oauth-manager.service';
import { MCP_TOKENS, OAUTH_TOKENS } from '../../utility/constants/injection-tokens.const';
import { McpHttpHandler } from './mcp-http.handler';
import { McpController } from './mcp.controller';
import { McpRateLimiter } from './mcp-rate-limiter';
import { CacheModule } from '@nestjs/cache-manager';

const SECRET = 'test-secret';
const SPA = 'https://spa.example.com';
const REDIRECT = 'http://localhost:53682/callback';
const VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

const store = new OAuthInMemoryStore();
const userManager = {
  getUserByEmail: async (email: string) => {
    if (email === 'beto@test.com') return { id: 20, email, name: 'Beto', surname: 'Gómez' };
    if (email !== 'ana@test.com') throw new Error('not found');
    return { id: 10, email, name: 'Ana', surname: 'Pérez' };
  },
  getUserById: async (id: number) =>
    id === 10 ? { id: 10, email: 'ana@test.com', name: 'Ana', surname: 'Pérez' } : id === 20 ? { id: 20, email: 'beto@test.com', name: 'Beto', surname: 'Gómez' } : null,
};
const config = { get: (key: string) => ({ JWT_TOKEN: SECRET, URL: SPA } as Record<string, string>)[key] } as unknown as ConfigService;
const oauthManager = new OAuthManagerService(store.clientAccess, store.codeAccess, store.grantAccess, userManager as unknown as UserManagerService, config);

@Module({
  imports: [CacheModule.register()],
  controllers: [McpController],
  providers: [
    McpHttpHandler,
    McpRateLimiter,
    {
      provide: MCP_TOKENS.MANAGER_SERVICE,
      // Las tools del dashboard se prueban en mcp-manager.service.spec; acá alcanza con whoami
      useFactory: () => new McpManagerService(
        userManager as unknown as UserManagerService,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
      ),
    },
    { provide: OAUTH_TOKENS.MANAGER_SERVICE, useValue: oauthManager },
  ],
})
class TestModule {}

// Flujo OAuth completo sobre HTTP real (Express ⇄ Request/Response), como lo hace Claude:
// metadata → registro → /authorize → consentimiento → /token → MCP → refresh → revocar
describe('McpController (HTTP)', () => {
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    Logger.overrideLogger(false);
    app = await NestFactory.create(TestModule, { logger: false });
    app.setGlobalPrefix('api', {
      exclude: [
        { path: '.well-known/oauth-protected-resource', method: RequestMethod.ALL },
        { path: '.well-known/oauth-authorization-server', method: RequestMethod.ALL },
      ],
    });
    await app.listen(0);
    base = (await app.getUrl()).replace('[::1]', 'localhost').replace('127.0.0.1', 'localhost');
  });

  afterAll(() => app.close());

  const mcp = (body: object, auth: string) =>
    fetch(`${base}/api/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: auth },
      body: JSON.stringify(body),
    });

  const tokenRequest = (params: Record<string, string>) =>
    fetch(`${base}/api/oauth/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
    });

  const whoami = { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'whoami', arguments: {} } };

  it('sin token responde 401 y la metadata lleva al servidor de autorización', async () => {
    const unauthorized = await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, '');
    expect(unauthorized.status).toBe(401);
    const header = unauthorized.headers.get('www-authenticate')!;
    const resourceMetadataUrl = /resource_metadata="([^"]+)"/.exec(header)![1];
    expect(resourceMetadataUrl).toBe(`${base}/.well-known/oauth-protected-resource`);

    const resource = await (await fetch(resourceMetadataUrl)).json();
    expect(resource.resource).toBe(`${base}/api/mcp`);
    const server = await (await fetch(`${resource.authorization_servers[0]}/.well-known/oauth-authorization-server`)).json();
    expect(server.token_endpoint).toBe(`${base}/api/oauth/token`);
  });

  it('el JWT del SPA ya no abre el MCP', async () => {
    const spaJwt = await new JwtService().signAsync({ id: 10, email: 'ana@test.com' }, { secret: SECRET });

    expect((await mcp(whoami, `Bearer ${spaJwt}`)).status).toBe(401);
  });

  it('registro, autorización, tokens, MCP, refresh y revocación', async () => {
    // 1. Registro dinámico
    const registration = await fetch(`${base}/api/oauth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ client_name: 'Claude Code', redirect_uris: [REDIRECT] }),
    });
    expect(registration.status).toBe(201);
    const { client_id: clientId } = await registration.json();

    // 2. /authorize manda a la pantalla de consentimiento del SPA
    const query = new URLSearchParams({
      client_id: clientId, redirect_uri: REDIRECT, response_type: 'code', code_challenge: CHALLENGE,
      code_challenge_method: 'S256', state: 'st-9', resource: `${base}/api/mcp`,
    });
    const authorize = await fetch(`${base}/api/oauth/authorize?${query}`, { redirect: 'manual' });
    expect(authorize.status).toBe(302);
    const consentUrl = new URL(authorize.headers.get('location')!);
    expect(`${consentUrl.origin}${consentUrl.pathname}`).toBe(`${SPA}/oauth/consent`);

    // 3. El usuario toca Permitir (lo que hace el API principal con la sesión del SPA)
    const callback = new URL(await oauthManager.decideConsent(10, consentUrl.searchParams, true));
    expect(callback.searchParams.get('state')).toBe('st-9');

    // 4. Claude canjea el código
    const tokenResponse = await tokenRequest({
      grant_type: 'authorization_code', code: callback.searchParams.get('code')!, client_id: clientId,
      redirect_uri: REDIRECT, code_verifier: VERIFIER, resource: `${base}/api/mcp`,
    });
    expect(tokenResponse.status).toBe(200);
    expect(tokenResponse.headers.get('cache-control')).toBe('no-store');
    const tokens = await tokenResponse.json();

    // 5. El MCP responde con el usuario que autorizó
    const call = await mcp(whoami, `Bearer ${tokens.access_token}`);
    expect((await call.json()).result.structuredContent).toEqual({ name: 'Ana Pérez', email: 'ana@test.com' });

    // 6. Refresh con rotación
    const refreshed = await (await tokenRequest({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: clientId })).json();
    expect(refreshed.refresh_token).not.toBe(tokens.refresh_token);
    expect((await mcp(whoami, `Bearer ${refreshed.access_token}`)).status).toBe(200);

    // 7. Revocar corta el acceso al instante
    const revoke = await fetch(`${base}/api/oauth/revoke`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: refreshed.refresh_token }).toString(),
    });
    expect(revoke.status).toBe(200);
    expect((await mcp(whoami, `Bearer ${refreshed.access_token}`)).status).toBe(401);
  });

  // Prueba de aislamiento (#292): dos cuentas conectan su Claude; cada una ve solo lo suyo y no puede usar
  // los tokens ni el código de la otra
  it('una segunda cuenta ve solo sus datos y no puede reusar tokens de otro usuario', async () => {
    const connect = async (userId: number) => {
      const { client_id: clientId } = await (await fetch(`${base}/api/oauth/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ client_name: 'Claude', redirect_uris: [REDIRECT] }),
      })).json();
      const query = new URLSearchParams({
        client_id: clientId, redirect_uri: REDIRECT, response_type: 'code', code_challenge: CHALLENGE,
        code_challenge_method: 'S256', state: 's', resource: `${base}/api/mcp`,
      });
      const code = new URL(await oauthManager.decideConsent(userId, query, true)).searchParams.get('code')!;
      return { clientId, code };
    };
    const exchange = (clientId: string, code: string) => tokenRequest({
      grant_type: 'authorization_code', code, client_id: clientId, redirect_uri: REDIRECT, code_verifier: VERIFIER, resource: `${base}/api/mcp`,
    });

    const ana = await connect(10);
    const beto = await connect(20);

    // El código de Ana no lo puede canjear el cliente de Beto (y queda quemado)
    expect((await exchange(beto.clientId, ana.code)).status).toBe(400);

    const betoTokens = await (await exchange(beto.clientId, beto.code)).json();
    const betoWhoami = await (await mcp(whoami, `Bearer ${betoTokens.access_token}`)).json();
    expect(betoWhoami.result.structuredContent).toEqual({ name: 'Beto Gómez', email: 'beto@test.com' });

    // El refresh token de Beto no sirve con el client_id de Ana
    const ana2 = await connect(10);
    const anaTokens = await (await exchange(ana2.clientId, ana2.code)).json();
    const stolen = await tokenRequest({ grant_type: 'refresh_token', refresh_token: betoTokens.refresh_token, client_id: ana2.clientId });
    expect(stolen.status).toBe(400);

    // Ana sigue viendo solo lo suyo
    const anaWhoami = await (await mcp(whoami, `Bearer ${anaTokens.access_token}`)).json();
    expect(anaWhoami.result.structuredContent).toEqual({ name: 'Ana Pérez', email: 'ana@test.com' });
  });

  it('un código inválido responde invalid_grant', async () => {
    const response = await tokenRequest({ grant_type: 'authorization_code', code: 'nope', client_id: 'x' });

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe('invalid_grant');
  });

  it('GET al MCP sin token responde 401 sin dejar la conexión abierta', async () => {
    const response = await fetch(`${base}/api/mcp`, { headers: { accept: 'text/event-stream' } });

    expect(response.status).toBe(401);
  });
});
