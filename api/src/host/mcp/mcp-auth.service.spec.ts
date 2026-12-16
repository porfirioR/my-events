import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserManagerService } from '../../manager/services';
import { McpAuthService } from './mcp-auth.service';

const SECRET = 'test-secret';

describe('McpAuthService', () => {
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
  const service = new McpAuthService(configService, jwtService, userManager);

  const token = (payload: object, secret = SECRET) => jwtService.signAsync(payload, { secret });

  it('acepta un JWT válido y devuelve el usuario', async () => {
    const user = await service.authenticate(`Bearer ${await token({ id: 10, email: 'ana@test.com' })}`);

    expect(user).toEqual({ id: 10, email: 'ana@test.com' });
  });

  it.each([
    ['sin header', null],
    ['header vacío', ''],
    ['otro esquema', 'Basic abc'],
    ['Bearer vacío', 'Bearer '],
    ['token basura', 'Bearer no-es-un-jwt'],
  ])('rechaza %s', async (_, header) => {
    expect(await service.authenticate(header)).toBeNull();
  });

  it('rechaza un token firmado con otro secreto', async () => {
    expect(await service.authenticate(`Bearer ${await token({ id: 10, email: 'ana@test.com' }, 'otro')}`)).toBeNull();
  });

  it('rechaza un usuario que ya no existe', async () => {
    expect(await service.authenticate(`Bearer ${await token({ id: 99, email: 'borrado@test.com' })}`)).toBeNull();
  });

  it('rechaza si el id del token no es el del usuario del email', async () => {
    expect(await service.authenticate(`Bearer ${await token({ id: 11, email: 'ana@test.com' })}`)).toBeNull();
  });

  it('rechaza un token sin id numérico', async () => {
    expect(await service.authenticate(`Bearer ${await token({ email: 'ana@test.com' })}`)).toBeNull();
  });

  it('rechaza un token vencido', async () => {
    const expired = await jwtService.signAsync({ id: 10, email: 'ana@test.com' }, { secret: SECRET, expiresIn: -10 });

    expect(await service.authenticate(`Bearer ${expired}`)).toBeNull();
  });
});
