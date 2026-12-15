import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserManagerService } from '../../manager/services';
import { MCP_USER, McpAuthGuard } from './mcp-auth.guard';

const SECRET = 'test-secret';

describe('McpAuthGuard', () => {
  const jwtService = new JwtService();
  const configService = { get: () => SECRET } as unknown as ConfigService;
  const users: Record<string, { id: number; email: string }> = {
    'ana@test.com': { id: 10, email: 'ana@test.com' },
  };
  const userManager = {
    getUserByEmail: jest.fn(async (email: string) => {
      if (!users[email]) throw new Error('not found');
      return users[email];
    }),
  } as unknown as UserManagerService;
  const guard = new McpAuthGuard(configService, jwtService, userManager);

  const run = async (headers: Record<string, string>) => {
    const request: Record<string, unknown> = { headers: { host: 'app.test', 'x-forwarded-proto': 'https', ...headers } };
    const response = { setHeader: jest.fn() };
    const context = {
      switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
    } as unknown as ExecutionContext;
    const result = await guard.canActivate(context).catch((error: unknown) => error);
    return { result, request, response };
  };

  const token = (payload: object, secret = SECRET) => jwtService.signAsync(payload, { secret });

  it('acepta un JWT válido en Authorization y deja el usuario en el request', async () => {
    const { result, request } = await run({ authorization: `Bearer ${await token({ id: 10, email: 'ana@test.com' })}` });

    expect(result).toBe(true);
    expect(request[MCP_USER]).toEqual({ id: 10, email: 'ana@test.com' });
  });

  it.each([
    ['sin header', {}],
    ['otro esquema', { authorization: 'Basic abc' }],
    ['Bearer vacío', { authorization: 'Bearer ' }],
    ['token basura', { authorization: 'Bearer no-es-un-jwt' }],
  ])('rechaza %s con 401 y WWW-Authenticate', async (_, headers) => {
    const { result, response } = await run(headers as Record<string, string>);

    expect(result).toBeInstanceOf(UnauthorizedException);
    expect(response.setHeader).toHaveBeenCalledWith(
      'WWW-Authenticate',
      'Bearer resource_metadata="https://app.test/.well-known/oauth-protected-resource"',
    );
  });

  it('rechaza un token firmado con otro secreto', async () => {
    const { result } = await run({ authorization: `Bearer ${await token({ id: 10, email: 'ana@test.com' }, 'otro')}` });

    expect(result).toBeInstanceOf(UnauthorizedException);
  });

  it('rechaza el token del SPA en su header propio: el MCP solo lee Authorization', async () => {
    const { result } = await run({ jwtusertoken: `Bearer ${await token({ id: 10, email: 'ana@test.com' })}` });

    expect(result).toBeInstanceOf(UnauthorizedException);
  });

  it('rechaza un usuario que ya no existe', async () => {
    const { result } = await run({ authorization: `Bearer ${await token({ id: 99, email: 'borrado@test.com' })}` });

    expect(result).toBeInstanceOf(UnauthorizedException);
  });

  it('rechaza si el id del token no es el del usuario del email', async () => {
    const { result } = await run({ authorization: `Bearer ${await token({ id: 11, email: 'ana@test.com' })}` });

    expect(result).toBeInstanceOf(UnauthorizedException);
  });

  it('rechaza un token vencido', async () => {
    const expired = await jwtService.signAsync({ id: 10, email: 'ana@test.com' }, { secret: SECRET, expiresIn: -10 });
    const { result } = await run({ authorization: `Bearer ${expired}` });

    expect(result).toBeInstanceOf(UnauthorizedException);
  });
});
