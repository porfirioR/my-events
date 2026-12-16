import { McpManagerService } from './mcp-manager.service';
import { UserManagerService } from './user-manager.service';

const URL = 'http://localhost/api/mcp';
const HEADERS = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };

const rpc = (id: number, method: string, params: object = {}) => ({ jsonrpc: '2.0', id, method, params });
const initialize = rpc(1, 'initialize', {
  protocolVersion: '2025-06-18',
  capabilities: {},
  clientInfo: { name: 'test', version: '1.0.0' },
});

describe('McpManagerService', () => {
  const userManager = {
    getUserByEmail: jest.fn().mockResolvedValue({ id: 10, email: 'ana@test.com', name: 'Ana', surname: 'Pérez', token: 'secreto' }),
  } as unknown as UserManagerService;
  const service = new McpManagerService(userManager);
  const user = { id: 10, email: 'ana@test.com' };

  // Sin sesión: cada pedido es independiente, igual que en Azure Functions
  const call = async (body: object) => {
    const response = await service.handle(user, new Request(URL, { method: 'POST', headers: HEADERS }), body);
    return { status: response.status, contentType: response.headers.get('content-type'), body: await response.json() };
  };

  it('responde initialize en JSON, sin SSE ni sesión', async () => {
    const result = await call(initialize);

    expect(result.status).toBe(200);
    expect(result.contentType).toContain('application/json');
    expect(result.body.result.serverInfo.name).toBe('my-events');
  });

  it('lista whoami como tool de solo lectura', async () => {
    const result = await call(rpc(2, 'tools/list'));

    const whoami = result.body.result.tools.find((tool: { name: string }) => tool.name === 'whoami');
    expect(whoami.annotations.readOnlyHint).toBe(true);
  });

  it('whoami devuelve el usuario del token sin datos sensibles', async () => {
    const result = await call(rpc(3, 'tools/call', { name: 'whoami', arguments: {} }));

    expect(result.body.result.structuredContent).toEqual({ name: 'Ana Pérez', email: 'ana@test.com' });
    expect(JSON.stringify(result.body)).not.toContain('secreto');
  });

  it.each(['GET', 'DELETE'])('rechaza %s con 405: sin sesión no hay stream ni sesión que cerrar', async method => {
    const response = await service.handle(user, new Request(URL, { method, headers: { accept: 'text/event-stream' } }), undefined);

    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('POST');
  });

  it('cada pedido es independiente: un tools/call sin initialize previo funciona', async () => {
    const result = await call(rpc(4, 'tools/call', { name: 'whoami', arguments: {} }));

    expect(result.status).toBe(200);
    expect(result.body.result.isError).toBeFalsy();
  });

  it('una tool inexistente devuelve error sin romper el servidor', async () => {
    const result = await call(rpc(5, 'tools/call', { name: 'borrar_todo', arguments: {} }));

    expect(result.body.error ?? result.body.result?.isError).toBeTruthy();
  });
});
