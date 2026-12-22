import { McpManagerService } from '../../manager/services/mcp-manager.service';
import { OAuthManagerService } from '../../manager/services/oauth-manager.service';
import { OAuthError } from '../../manager/models/oauth';
import { McpHttpHandler } from './mcp-http.handler';

const ORIGIN = 'https://mcp.example.net';
const USER = { id: 10, email: 'ana@test.com', grantId: 5 };

describe('McpHttpHandler', () => {
  const managerService = {
    handle: jest.fn(async () => Response.json({ ok: true })),
  } as unknown as McpManagerService;
  const oauthService = {
    authenticate: jest.fn(async (header: string | null) => (header === 'Bearer valido' ? USER : null)),
    register: jest.fn(async () => ({ client_id: 'c1' })),
    authorize: jest.fn(async () => 'https://spa.example.com/oauth/consent?client_id=c1'),
    token: jest.fn(async () => ({ access_token: 'a', refresh_token: 'r' })),
    revoke: jest.fn(async () => undefined),
  } as unknown as OAuthManagerService;
  const handler = new McpHttpHandler(managerService, oauthService);

  beforeEach(() => jest.clearAllMocks());

  const request = (path: string, init: RequestInit = {}) => new Request(`${ORIGIN}${path}`, init);

  it.each(['/.well-known/oauth-protected-resource', '/api/.well-known/oauth-protected-resource'])(
    'publica la metadata del recurso en %s',
    async path => {
      const response = await handler.handle(request(path));

      expect(response.status).toBe(200);
      expect(response.headers.get('access-control-allow-origin')).toBe('*');
      expect(await response.json()).toEqual({
        resource: `${ORIGIN}/api/mcp`,
        authorization_servers: [ORIGIN],
        bearer_methods_supported: ['header'],
        scopes_supported: ['read'],
        resource_name: 'my-events',
      });
    },
  );

  it('publica la metadata del servidor de autorización', async () => {
    const response = await handler.handle(request('/.well-known/oauth-authorization-server'));
    const body = await response.json();

    expect(body.issuer).toBe(ORIGIN);
    expect(body.authorization_endpoint).toBe(`${ORIGIN}/api/oauth/authorize`);
    expect(body.registration_endpoint).toBe(`${ORIGIN}/api/oauth/register`);
  });

  it('la metadata solo acepta GET y el preflight responde 204', async () => {
    expect((await handler.handle(request('/.well-known/oauth-protected-resource', { method: 'POST' }))).status).toBe(405);
    const preflight = await handler.handle(request('/api/oauth/token', { method: 'OPTIONS' }));
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-headers')).toContain('Authorization');
  });

  it('registra clientes con el body JSON', async () => {
    const body = { redirect_uris: ['https://claude.ai/cb'] };
    const response = await handler.handle(request('/api/oauth/register', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }));

    expect(response.status).toBe(201);
    expect(oauthService.register).toHaveBeenCalledWith(body);
  });

  it('/authorize redirige a donde dice el servidor de autorización', async () => {
    const response = await handler.handle(request('/api/oauth/authorize?client_id=c1'));

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('https://spa.example.com/oauth/consent?client_id=c1');
    expect((oauthService.authorize as jest.Mock).mock.calls[0][1]).toBe(ORIGIN);
  });

  it('/token lee el form y responde sin caché', async () => {
    const response = await handler.handle(request('/api/oauth/token', {
      method: 'POST',
      body: 'grant_type=authorization_code&code=abc',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    }));

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const form = (oauthService.token as jest.Mock).mock.calls[0][0] as URLSearchParams;
    expect(form.get('code')).toBe('abc');
  });

  it('/token también acepta el body ya leído por Nest', async () => {
    await handler.handle(request('/api/oauth/token', { method: 'POST' }), { grant_type: 'refresh_token', refresh_token: 'r1' });

    const form = (oauthService.token as jest.Mock).mock.calls[0][0] as URLSearchParams;
    expect(form.get('refresh_token')).toBe('r1');
  });

  it('los errores OAuth responden con el formato de la especificación', async () => {
    (oauthService.token as jest.Mock).mockRejectedValueOnce(new OAuthError('invalid_grant', 'expired code'));
    const response = await handler.handle(request('/api/oauth/token', { method: 'POST', body: 'grant_type=authorization_code' }));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_grant', error_description: 'expired code' });
  });

  it('sin token responde 401 con WWW-Authenticate y no llega al servidor MCP', async () => {
    const response = await handler.handle(request('/api/mcp', { method: 'POST' }));

    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toBe(
      `Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource", scope="read"`,
    );
    expect(managerService.handle).not.toHaveBeenCalled();
  });

  it('con token válido pasa el pedido al servidor MCP con el usuario y el body', async () => {
    const req = request('/api/mcp/', { method: 'POST', headers: { authorization: 'Bearer valido' } });
    const body = { jsonrpc: '2.0', id: 1, method: 'tools/list' };

    const response = await handler.handle(req, body);

    expect(response.status).toBe(200);
    expect(oauthService.authenticate).toHaveBeenCalledWith('Bearer valido', ORIGIN);
    expect(managerService.handle).toHaveBeenCalledWith({ id: 10, email: 'ana@test.com' }, req, body);
  });

  it.each(['/', '/api/dashboard/summary', '/api/mcpx', '/.well-known/otra', '/api/oauth/consent'])('responde 404 en %s', async path => {
    const response = await handler.handle(request(path, { headers: { authorization: 'Bearer valido' } }));

    expect(response.status).toBe(404);
    expect(managerService.handle).not.toHaveBeenCalled();
  });
});
