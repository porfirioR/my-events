import { All, Controller, Req, Res } from '@nestjs/common';
import { Request as ExpressRequest, Response as ExpressResponse } from 'express';
import { Public } from '../decorators/public.decorator';
import { requestOrigin } from '../../utility/helpers/request-origin.helper';
import { McpHttpHandler } from './mcp-http.handler';

// Solo para desarrollo local: en producción el MCP corre en su propia Function App (mcp-function/).
// Pasa el pedido de Express al handler estándar y devuelve su respuesta tal cual.
@Controller()
@Public()
export class McpController {
  constructor(private readonly mcpHttpHandler: McpHttpHandler) {}

  // /.well-known queda fuera del prefijo /api (main.ts), como en producción
  @All([
    'mcp',
    '.well-known/oauth-protected-resource',
    '.well-known/oauth-authorization-server',
    'oauth/register',
    'oauth/authorize',
    'oauth/token',
    'oauth/revoke',
  ])
  async handle(@Req() req: ExpressRequest, @Res() res: ExpressResponse): Promise<void> {
    const response = await this.mcpHttpHandler.handle(this.toWebRequest(req), req.method === 'POST' ? req.body : undefined);

    res.status(response.status);
    response.headers.forEach((value, key) => res.setHeader(key, value));
    res.send(Buffer.from(await response.arrayBuffer()));
  }

  private toWebRequest = (req: ExpressRequest): Request => {
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (key === 'content-length') continue;
      if (typeof value === 'string') headers.set(key, value);
      else if (Array.isArray(value)) headers.set(key, value.join(', '));
    }
    return new Request(`${requestOrigin(req.headers)}${req.originalUrl}`, { method: req.method, headers });
  };
}
