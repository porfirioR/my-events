import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserManagerService } from '../../manager/services';
import { McpUser } from '../../manager/services/mcp-manager.service';
import { JWT_TOKEN } from '../../utility/constants';

// Los clientes MCP (Claude) mandan el token en Authorization: Bearer, no en el header propio del SPA.
// Por ahora acepta el JWT de my-events (#290); con OAuth (#236) pasa a aceptar solo los tokens emitidos para el MCP.
@Injectable()
export class McpAuthService {
  constructor(
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
    private readonly userManagerService: UserManagerService,
  ) {}

  public authenticate = async (authorization: string | null | undefined): Promise<McpUser | null> => {
    if (typeof authorization !== 'string') return null;
    const [type, token] = authorization.split(' ');
    if (type !== 'Bearer' || !token) return null;

    try {
      const payload = await this.jwtService.verifyAsync(token, { secret: this.configService.get<string>(JWT_TOKEN) });
      if (!payload?.email || typeof payload.id !== 'number') return null;
      const user = await this.userManagerService.getUserByEmail(payload.email);
      return user && user.id === payload.id ? { id: user.id, email: user.email } : null;
    } catch {
      return null;
    }
  };
}
