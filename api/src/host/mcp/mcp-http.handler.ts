import { Inject, Injectable } from '@nestjs/common';
import { McpManagerService } from '../../manager/services/mcp-manager.service';
import { MCP_TOKENS } from '../../utility/constants/injection-tokens.const';
import { McpAuthService } from './mcp-auth.service';

export const MCP_ENDPOINT_PATH = '/api/mcp';
// Metadata del recurso protegido (RFC 9728): Claude la busca cuando el MCP responde 401
export const MCP_PROTECTED_RESOURCE_PATH = '/.well-known/oauth-protected-resource';

// Punto de entrada HTTP del conector de Claude (#214), con Request/Response estándar para que lo usen igual
// la Function App propia del MCP (producción) y Nest (desarrollo local).
// No vive detrás de Static Web Apps: SWA reemplaza el header Authorization y pierde los headers de respuesta (spike #290).
@Injectable()
export class McpHttpHandler {
  constructor(
    private readonly mcpAuthService: McpAuthService,
    @Inject(MCP_TOKENS.MANAGER_SERVICE)
    private readonly mcpManagerService: McpManagerService,
  ) {}

  // parsedBody: el body ya leído por Nest; en la Function llega sin leer dentro del Request
  public handle = async (request: Request, parsedBody?: unknown): Promise<Response> => {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');

    if (path === MCP_PROTECTED_RESOURCE_PATH || path === `/api${MCP_PROTECTED_RESOURCE_PATH}`) {
      if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
      return Response.json(this.protectedResource(url.origin));
    }

    if (path === MCP_ENDPOINT_PATH) {
      const user = await this.mcpAuthService.authenticate(request.headers.get('authorization'));
      if (!user) {
        return Response.json(
          { error: 'invalid_token' },
          { status: 401, headers: { 'WWW-Authenticate': `Bearer resource_metadata="${url.origin}${MCP_PROTECTED_RESOURCE_PATH}"` } },
        );
      }
      return this.mcpManagerService.handle(user, request, parsedBody);
    }

    return Response.json({ error: 'not_found' }, { status: 404 });
  };

  private protectedResource = (origin: string) => ({
    resource: `${origin}${MCP_ENDPOINT_PATH}`,
    // El servidor de autorización llega con #236; hasta entonces el token es el JWT de my-events
    authorization_servers: [origin],
    bearer_methods_supported: ['header'],
    resource_name: 'my-events',
  });
}
