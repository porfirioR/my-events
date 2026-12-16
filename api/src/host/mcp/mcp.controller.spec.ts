import { INestApplication, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { UserManagerService } from '../../manager/services';
import { McpManagerService } from '../../manager/services/mcp-manager.service';import { MCP_TOKENS } from '../../utility/constants/injection-tokens.const';
import { McpAuthService } from './mcp-auth.service';
import { McpHttpHandler } from './mcp-http.handler';
import { McpController } from './mcp.controller';

const SECRET = 'test-secret';
const userManager = {
  getUserByEmail: async (email: string) => {
    if (email !== 'ana@test.com') throw new Error('not found');
    return { id: 10, email, name: 'Ana', surname: 'Pérez' };
  },
};

@Module({
  controllers: [McpController],
  providers: [
    McpHttpHandler,
    McpAuthService,
    JwtService,
    { provide: ConfigService, useValue: { get: () => SECRET } },
    { provide: UserManagerService, useValue: userManager },
    {
      provide: MCP_TOKENS.MANAGER_SERVICE,
      // Las tools del dashboard se prueban en mcp-manager.service.spec; acá alcanza con whoami
      useFactory: () => new McpManagerService(userManager as unknown as UserManagerService, {} as never, {} as never),
    },
  ],
})
class TestModule {}

// Flujo completo sobre HTTP real (Express ⇄ Request/Response del SDK), como lo usa Claude Code en local
describe('McpController (HTTP)', () => {
  let app: INestApplication;
  let base: string;
  let token: string;

  beforeAll(async () => {
    app = await NestFactory.create(TestModule, { logger: false });
    app.setGlobalPrefix('api');
    await app.listen(0);
    base = (await app.getUrl()).replace('[::1]', 'localhost');
    token = await new JwtService().signAsync({ id: 10, email: 'ana@test.com' }, { secret: SECRET });
  });

  afterAll(() => app.close());

  const post = (body: object, auth = `Bearer ${token}`) =>
    fetch(`${base}/api/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: auth },
      body: JSON.stringify(body),
    });

  it('initialize y whoami con token válido', async () => {
    const init = await post({
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } },
    });
    expect(init.status).toBe(200);
    expect(init.headers.get('content-type')).toContain('application/json');
    expect((await init.json()).result.serverInfo.name).toBe('my-events');

    const call = await post({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'whoami', arguments: {} } });
    expect((await call.json()).result.structuredContent).toEqual({ name: 'Ana Pérez', email: 'ana@test.com' });
  });

  it('las notificaciones (sin id) responden 202', async () => {
    const response = await post({ jsonrpc: '2.0', method: 'notifications/initialized' });

    expect(response.status).toBe(202);
  });

  it('sin token responde 401 con la URL de la metadata', async () => {
    const response = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, '');

    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toBe(`Bearer resource_metadata="${base}/.well-known/oauth-protected-resource"`);
  });

  it('GET con token responde 405 sin dejar la conexión abierta', async () => {
    const response = await fetch(`${base}/api/mcp`, { headers: { accept: 'text/event-stream', authorization: `Bearer ${token}` } });

    expect(response.status).toBe(405);
  });

  it('la metadata apunta al endpoint MCP', async () => {
    const response = await fetch(`${base}/api/.well-known/oauth-protected-resource`);

    expect((await response.json()).resource).toBe(`${base}/api/mcp`);
  });
});
