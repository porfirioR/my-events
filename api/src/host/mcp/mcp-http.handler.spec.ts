import { McpManagerService } from '../../manager/services/mcp-manager.service';
import { McpAuthService } from './mcp-auth.service';
import { McpHttpHandler } from './mcp-http.handler';

const ORIGIN = 'https://mcp.example.net';
const USER = { id: 10, email: 'ana@test.com' };

describe('McpHttpHandler', () => {
  const authService = {
    authenticate: jest.fn(async (header: string | null) => (header === 'Bearer valido' ? USER : null)),
  } as unknown as McpAuthService;
  const managerService = {
    handle: jest.fn(async () => Response.json({ ok: true })),
  } as unknown as McpManagerService;
  const handler = new McpHttpHandler(authService, managerService);

  beforeEach(() => jest.clearAllMocks());

  const request = (path: string, init: RequestInit = {}) => new Request(`${ORIGIN}${path}`, init);

  it.each(['/.well-known/oauth-protected-resource', '/api/.well-known/oauth-protected-resource'])(
    'publica la metadata del recurso en %s',
    async path => {
      const response = await handler.handle(request(path));

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('application/json');
      expect(await response.json()).toEqual({
        resource: `${ORIGIN}/api/mcp`,
        authorization_servers: [ORIGIN],
        bearer_methods_supported: ['header'],
        resource_name: 'my-events',
      });
    },
  );

  it('la metadata solo acepta GET', async () => {
    const response = await handler.handle(request('/.well-known/oauth-protected-resource', { method: 'POST' }));

    expect(response.status).toBe(405);
  });

  it('sin token responde 401 con WWW-Authenticate y no llega al servidor MCP', async () => {
    const response = await handler.handle(request('/api/mcp', { method: 'POST' }));

    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toBe(
      `Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource"`,
    );
    expect(managerService.handle).not.toHaveBeenCalled();
  });

  it('con token válido pasa el pedido al servidor MCP con el usuario y el body', async () => {
    const req = request('/api/mcp/', { method: 'POST', headers: { authorization: 'Bearer valido' } });
    const body = { jsonrpc: '2.0', id: 1, method: 'tools/list' };

    const response = await handler.handle(req, body);

    expect(response.status).toBe(200);
    expect(managerService.handle).toHaveBeenCalledWith(USER, req, body);
  });

  it.each(['/', '/api/dashboard/summary', '/api/mcpx', '/.well-known/otra'])('responde 404 en %s', async path => {
    const response = await handler.handle(request(path, { headers: { authorization: 'Bearer valido' } }));

    expect(response.status).toBe(404);
    expect(managerService.handle).not.toHaveBeenCalled();
  });
});
