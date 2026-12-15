import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserManagerService } from '../../manager/services';
import { McpUser } from '../../manager/services/mcp-manager.service';
import { JWT_TOKEN } from '../../utility/constants';
import { MCP_PROTECTED_RESOURCE_PATH, requestOrigin } from '../../utility/helpers/request-origin.helper';

export const MCP_USER = 'mcpUser';

// Los clientes MCP (Claude) mandan el token en Authorization: Bearer, no en el header propio del SPA.
// Por ahora acepta el JWT de my-events (#290); con OAuth (#236) pasa a aceptar solo los tokens emitidos para el MCP.
// Sin token válido responde 401 con WWW-Authenticate apuntando a la metadata, como pide la especificación de MCP.
@Injectable()
export class McpAuthGuard implements CanActivate {
  constructor(
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
    private readonly userManagerService: UserManagerService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest();
    const response = http.getResponse();

    const user = await this.authenticate(request.headers?.authorization);
    if (!user) {
      const metadataUrl = `${requestOrigin(request.headers)}${MCP_PROTECTED_RESOURCE_PATH}`;
      response.setHeader('WWW-Authenticate', `Bearer resource_metadata="${metadataUrl}"`);
      throw new UnauthorizedException();
    }

    request[MCP_USER] = user;
    return true;
  }

  private authenticate = async (header: unknown): Promise<McpUser | null> => {
    if (typeof header !== 'string') return null;
    const [type, token] = header.split(' ');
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
