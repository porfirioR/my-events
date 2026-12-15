import { NestFactory } from '@nestjs/core';
import { McpAppModule } from './mcp-app.module';
import { McpHttpHandler } from './host/mcp/mcp-http.handler';

// Arranque de la Function App del MCP (mcp-function/index.js). Sin servidor HTTP de Nest:
// Azure Functions recibe el pedido y Nest solo arma las dependencias del handler.
export const createMcpHandler = async (): Promise<McpHttpHandler> => {
  const app = await NestFactory.createApplicationContext(McpAppModule, { logger: ['error', 'warn', 'log'] });
  return app.get(McpHttpHandler);
};
