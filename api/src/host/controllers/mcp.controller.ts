import { All, Controller, Get, Inject, Req, Res, UseGuards } from '@nestjs/common';
import { Request as ExpressRequest, Response as ExpressResponse } from 'express';
import { Public } from '../decorators/public.decorator';
import { MCP_USER, McpAuthGuard } from '../guards/mcp-auth.guard';
import { McpManagerService, McpUser } from '../../manager/services/mcp-manager.service';
import { MCP_TOKENS } from '../../utility/constants/injection-tokens.const';
import { MCP_ENDPOINT_PATH, MCP_PROTECTED_RESOURCE_PATH, requestOrigin } from '../../utility/helpers/request-origin.helper';

// Conector de Claude (#214): endpoint MCP (Streamable HTTP). No usa el JWT del SPA (header propio) sino
// Authorization: Bearer, que es lo que mandan los clientes MCP; por eso tiene su propio guard.
@Controller('mcp')
@Public()
export class McpController {
  constructor(
    @Inject(MCP_TOKENS.MANAGER_SERVICE)
    private readonly mcpManagerService: McpManagerService,
  ) {}

  // TEMPORAL (spike #290): muestra qué headers llegan a la Function detrás de Static Web Apps.
  // Solo nombres y presencia, nunca valores. Borrar al cerrar el spike.
  @Get('diagnostics')
  diagnostics(@Req() req: ExpressRequest) {
    const authorization = req.headers.authorization;
    return {
      origin: requestOrigin(req.headers),
      originalUrl: req.originalUrl,
      authorization: {
        present: typeof authorization === 'string',
        scheme: typeof authorization === 'string' ? authorization.split(' ')[0] : null,
        length: typeof authorization === 'string' ? authorization.length : 0,
      },
      jwtUserTokenPresent: typeof req.headers['jwtusertoken'] === 'string',
      headerNames: Object.keys(req.headers).sort(),
    };
  }

  @All()
  @UseGuards(McpAuthGuard)
  async handle(@Req() req: ExpressRequest, @Res() res: ExpressResponse): Promise<void> {
    const user = (req as unknown as Record<string, McpUser>)[MCP_USER];
    const response = await this.mcpManagerService.handle(user, this.toWebRequest(req), req.body);

    res.status(response.status);
    response.headers.forEach((value, key) => res.setHeader(key, value));
    res.send(await response.text());
  }

  // El transporte del SDK trabaja con Request/Response estándar; el body ya lo parseó Nest
  private toWebRequest = (req: ExpressRequest): Request => {
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (key === 'content-length') continue;
      if (typeof value === 'string') headers.set(key, value);
      else if (Array.isArray(value)) headers.set(key, value.join(', '));
    }
    return new Request(`${requestOrigin(req.headers)}${MCP_ENDPOINT_PATH}`, { method: req.method, headers });
  };
}

// Metadata del recurso protegido (RFC 9728). En producción Static Web Apps reescribe /.well-known/... a /api/.well-known/...
@Controller('.well-known')
@Public()
export class WellKnownController {
  @Get(MCP_PROTECTED_RESOURCE_PATH.replace('/.well-known/', ''))
  protectedResource(@Req() req: ExpressRequest) {
    const origin = requestOrigin(req.headers);
    return {
      resource: `${origin}${MCP_ENDPOINT_PATH}`,
      // El servidor de autorización llega con #236; hasta entonces el token es el JWT de my-events
      authorization_servers: [origin],
      bearer_methods_supported: ['header'],
      resource_name: 'my-events',
    };
  }
}
