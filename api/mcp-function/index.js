// Function App del conector de Claude (#214). Modelo v4 de Azure Functions: una sola función HTTP
// que recibe todas las rutas (/api/mcp y /.well-known/...) y se las pasa al handler del API compilado.
//
// Va en JavaScript a propósito: el API usa @azure/functions 3 (Static Web Apps, modelo v3) y esta Function
// necesita la 4; el workflow mcp-function.yml arma un paquete aparte con la 4. Los dos modelos no pueden convivir.
const { app } = require('@azure/functions');
const { createMcpHandler } = require('./dist/src/main.mcp-function');

// Nest arranca una vez por instancia; si falla se reintenta en el próximo pedido
let handlerPromise;
const getHandler = () => {
  handlerPromise ??= createMcpHandler().catch(error => {
    handlerPromise = undefined;
    throw error;
  });
  return handlerPromise;
};

app.http('mcp', {
  route: '{*segments}',
  // OPTIONS: preflight de CORS de los endpoints OAuth (#236)
  methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  authLevel: 'anonymous',
  handler: async (req, context) => {
    try {
      const handler = await getHandler();
      const hasBody = req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS';
      const request = new Request(req.url, {
        method: req.method,
        headers: Object.fromEntries(req.headers.entries()),
        body: hasBody ? Buffer.from(await req.arrayBuffer()) : undefined,
      });

      const response = await handler.handle(request);
      return {
        status: response.status,
        headers: Object.fromEntries(response.headers.entries()),
        body: Buffer.from(await response.arrayBuffer()),
      };
    } catch (error) {
      context.error(`MCP request failed: ${error instanceof Error ? error.stack : error}`);
      return { status: 500, jsonBody: { error: 'server_error' } };
    }
  },
});
