import { Injectable } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { UserManagerService } from './user-manager.service';

export interface McpUser {
  id: number;
  email: string;
}

// Servidor MCP del conector de Claude (#214). Sin estado: cada pedido arma su servidor con el usuario del token,
// porque Azure Functions no garantiza que el siguiente pedido caiga en la misma instancia.
// Respuestas en JSON (sin SSE): el adaptador de Azure Functions junta la respuesta entera antes de enviarla.
@Injectable()
export class McpManagerService {
  constructor(private readonly userManagerService: UserManagerService) {}

  public handle = async (user: McpUser, request: Request, parsedBody: unknown): Promise<Response> => {
    // Sin sesión no hay stream de notificaciones (GET) ni sesión que cerrar (DELETE). El SDK igual abriría un SSE
    // que nunca termina y la Function quedaría colgada hasta el timeout: la especificación permite responder 405.
    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    }

    const server = this.createServer(user);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    try {
      return await transport.handleRequest(request, { parsedBody });
    } finally {
      await server.close();
    }
  };

  private createServer = (user: McpUser): McpServer => {
    const server = new McpServer({ name: 'my-events', version: '1.0.0' });

    server.registerTool(
      'whoami',
      {
        title: 'Usuario conectado',
        description: 'Devuelve el nombre y el email del usuario de my-events conectado. Útil para confirmar con qué cuenta se está consultando.',
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async () => {
        const model = await this.userManagerService.getUserByEmail(user.email);
        const result = { name: [model.name, model.surname].filter(Boolean).join(' '), email: model.email };
        return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result };
      },
    );

    return server;
  };
}
