import { Inject, Injectable, Logger } from '@nestjs/common';
import { McpManagerService } from '../../manager/services/mcp-manager.service';
import { OAuthManagerService } from '../../manager/services/oauth-manager.service';
import { OAuthError } from '../../manager/models/oauth';
import { MCP_TOKENS, OAUTH_TOKENS } from '../../utility/constants/injection-tokens.const';
import {
  MCP_RESOURCE_PATH,
  OAUTH_AUTHORIZE_PATH,
  OAUTH_REGISTER_PATH,
  OAUTH_REVOKE_PATH,
  OAUTH_SCOPE,
  OAUTH_TOKEN_PATH,
  OAuthHelper,
} from '../../utility/helpers/oauth.helper';
import { MCP_RATE_LIMITS, McpRateLimiter } from './mcp-rate-limiter';

export const MCP_ENDPOINT_PATH = MCP_RESOURCE_PATH;
// Metadata del recurso protegido (RFC 9728): Claude la busca cuando el MCP responde 401
export const MCP_PROTECTED_RESOURCE_PATH = '/.well-known/oauth-protected-resource';
// Metadata del servidor de autorización (RFC 8414): de ahí Claude saca registro, /authorize y /token
export const OAUTH_AUTHORIZATION_SERVER_PATH = '/.well-known/oauth-authorization-server';

// Los tokens viajan en el header Authorization, nunca en cookies: abrir CORS no expone sesiones del navegador
// y deja usar clientes web como el MCP Inspector
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Mcp-Protocol-Version',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Retry-After',
};
// RFC 6749 §5.1: las respuestas con tokens no se guardan en ninguna caché
const NO_STORE = { 'Cache-Control': 'no-store', Pragma: 'no-cache' };

// Punto de entrada HTTP del conector de Claude (#214): el MCP y su servidor OAuth (#236), con Request/Response
// estándar para que lo usen igual la Function App propia del MCP (producción) y Nest (desarrollo local).
// No vive detrás de Static Web Apps: SWA reemplaza el header Authorization y pierde los headers de respuesta (spike #290).
@Injectable()
export class McpHttpHandler {
  private readonly logger = new Logger(McpHttpHandler.name);

  constructor(
    @Inject(MCP_TOKENS.MANAGER_SERVICE)
    private readonly mcpManagerService: McpManagerService,
    @Inject(OAUTH_TOKENS.MANAGER_SERVICE)
    private readonly oauthManagerService: OAuthManagerService,
    private readonly rateLimiter: McpRateLimiter,
  ) {}

  // parsedBody: el body ya leído por Nest; en la Function llega sin leer dentro del Request
  public handle = async (request: Request, parsedBody?: unknown): Promise<Response> => {
    const url = new URL(request.url);
    // En local las rutas /.well-known también pueden llegar con el prefijo /api
    const path = url.pathname.replace(/\/+$/, '').replace(/^\/api(?=\/\.well-known\/)/, '');

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });

    try {
      // await: sin él, un OAuthError rechazaría la promesa ya devuelta y no llegaría al catch
      return await this.route(request, url, path, parsedBody);
    } catch (error) {
      if (error instanceof OAuthError) {
        return this.json({ error: error.error, error_description: error.description }, error.status, NO_STORE);
      }
      throw error;
    }
  };

  private route = (request: Request, url: URL, path: string, parsedBody: unknown): Response | Promise<Response> => {
    switch (path) {
      case MCP_PROTECTED_RESOURCE_PATH:
        return this.onlyGet(request, () => this.json(this.protectedResource(url.origin)));
      case OAUTH_AUTHORIZATION_SERVER_PATH:
        return this.onlyGet(request, () => this.json(OAuthHelper.authorizationServerMetadata(url.origin)));
      case OAUTH_REGISTER_PATH:
        return this.onlyPost(request, async () => {
          const limited = await this.limit('register', this.clientIp(request));
          if (limited) return limited;
          return this.json(await this.oauthManagerService.register(await this.readJson(request, parsedBody)), 201, NO_STORE);
        });
      case OAUTH_AUTHORIZE_PATH:
        return this.onlyGet(request, async () => this.redirect(await this.oauthManagerService.authorize(url.searchParams, url.origin)));
      case OAUTH_TOKEN_PATH:
        return this.onlyPost(request, async () => {
          const form = await this.readForm(request, parsedBody);
          const limited = await this.limit('token', form.get('client_id') ?? this.clientIp(request));
          if (limited) return limited;
          return this.json(await this.oauthManagerService.token(form, url.origin), 200, NO_STORE);
        });
      case OAUTH_REVOKE_PATH:
        return this.onlyPost(request, async () => {
          await this.oauthManagerService.revoke(await this.readForm(request, parsedBody), url.origin);
          return new Response(null, { status: 200, headers: CORS_HEADERS });
        });
      case MCP_ENDPOINT_PATH:
        return this.handleMcp(request, url, parsedBody);
      default:
        return this.json({ error: 'not_found' }, 404);
    }
  };

  // Response.redirect deja los headers inmutables; así se pueden copiar en Express y en la Function
  private redirect = (location: string): Response => new Response(null, { status: 302, headers: { Location: location, ...NO_STORE } });

  private handleMcp = async (request: Request, url: URL, parsedBody: unknown): Promise<Response> => {
    const user = await this.oauthManagerService.authenticate(request.headers.get('authorization'), url.origin);
    if (!user) {
      return this.json({ error: 'invalid_token' }, 401, {
        'WWW-Authenticate': `Bearer resource_metadata="${url.origin}${MCP_PROTECTED_RESOURCE_PATH}", scope="${OAUTH_SCOPE}"`,
      });
    }
    // Se lee acá (sin consumir el original) para saber qué tool se llamó; el manager recibe el mismo body
    const body = parsedBody ?? (request.method === 'POST' ? await request.clone().json().catch(() => undefined) : undefined);
    const tools = this.toolNames(body);
    const limited = await this.limit('mcp', String(user.id));
    if (limited) {
      this.logger.warn(`MCP call rate limited: user ${user.id}, tools [${tools.join(', ')}]`);
      return limited;
    }

    const start = Date.now();
    const response = await this.mcpManagerService.handle({ id: user.id, email: user.email }, request, body);
    const headers = new Headers(response.headers);
    Object.entries(CORS_HEADERS).forEach(([key, value]) => headers.set(key, value));
    const payload = await response.arrayBuffer();
    // Log sin montos ni argumentos: usuario, métodos/tools, duración y resultado
    this.logger.log(`MCP call: user ${user.id}, ${tools.length ? `tools [${tools.join(', ')}]` : `methods [${this.methods(body).join(', ')}]`}, ${Date.now() - start} ms, ${this.outcome(response.status, payload)}`);
    return new Response(payload, { status: response.status, headers });
  };

  // 429 con Retry-After si la clave ya usó su límite; null si puede seguir
  private limit = async (scope: keyof typeof MCP_RATE_LIMITS, key: string): Promise<Response | null> => {
    const result = await this.rateLimiter.hit(scope, key);
    if (result.allowed) return null;
    if (scope !== 'mcp') this.logger.warn(`OAuth ${scope} rate limited: ${scope === 'token' ? 'client' : 'ip'} ${key}`);
    return this.json(
      { error: 'rate_limited', error_description: `Too many requests. Try again in ${result.retryAfterSeconds} seconds.` },
      429,
      { 'Retry-After': String(result.retryAfterSeconds), ...NO_STORE },
    );
  };

  // Azure y los proxies ponen la IP real primera en x-forwarded-for
  private clientIp = (request: Request): string =>
    request.headers.get('x-forwarded-for')?.split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown';

  private rpcMessages = (body: unknown): { method?: unknown; params?: { name?: unknown } }[] =>
    (Array.isArray(body) ? body : [body]).filter((m): m is { method?: unknown; params?: { name?: unknown } } => !!m && typeof m === 'object');

  private methods = (body: unknown): string[] => this.rpcMessages(body).map(m => (typeof m.method === 'string' ? m.method : '?'));

  private toolNames = (body: unknown): string[] =>
    this.rpcMessages(body).filter(m => m.method === 'tools/call').map(m => (typeof m.params?.name === 'string' ? m.params.name : '?'));

  // ok, tool_error (la tool falló o los argumentos no son válidos), rpc_error o el status HTTP
  private outcome = (status: number, payload: ArrayBuffer): string => {
    if (status >= 400) return `http_${status}`;
    try {
      const messages = [JSON.parse(new TextDecoder().decode(payload))].flat();
      if (messages.some(m => m?.error)) return 'rpc_error';
      if (messages.some(m => m?.result?.isError)) return 'tool_error';
    } catch {
      // 202 sin cuerpo (notificaciones) u otra respuesta que no es JSON
    }
    return 'ok';
  };

  private protectedResource = (origin: string) => ({
    resource: OAuthHelper.mcpResource(origin),
    authorization_servers: [origin],
    bearer_methods_supported: ['header'],
    scopes_supported: [OAUTH_SCOPE],
    resource_name: 'my-events',
  });

  private onlyGet = (request: Request, handler: () => Response | Promise<Response>): Response | Promise<Response> =>
    request.method === 'GET' || request.method === 'HEAD' ? handler() : this.json({ error: 'method_not_allowed' }, 405, { Allow: 'GET' });

  private onlyPost = (request: Request, handler: () => Promise<Response>): Response | Promise<Response> =>
    request.method === 'POST' ? handler() : this.json({ error: 'method_not_allowed' }, 405, { Allow: 'POST' });

  private json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
    Response.json(body, { status, headers: { ...CORS_HEADERS, ...headers } });

  private readJson = async (request: Request, parsedBody: unknown): Promise<unknown> => {
    if (parsedBody !== undefined) return parsedBody;
    try {
      return await request.json();
    } catch {
      throw new OAuthError('invalid_client_metadata', 'body must be JSON');
    }
  };

  // /token y /revoke reciben application/x-www-form-urlencoded (RFC 6749); algunos clientes mandan JSON
  private readForm = async (request: Request, parsedBody: unknown): Promise<URLSearchParams> => {
    if (parsedBody && typeof parsedBody === 'object') return this.toParams(parsedBody as Record<string, unknown>);
    const text = await request.text();
    if ((request.headers.get('content-type') ?? '').includes('application/json')) {
      try {
        return this.toParams(JSON.parse(text));
      } catch {
        throw new OAuthError('invalid_request', 'body must be form-urlencoded or JSON');
      }
    }
    return new URLSearchParams(text);
  };

  private toParams = (body: Record<string, unknown>): URLSearchParams => {
    const params = new URLSearchParams();
    Object.entries(body ?? {}).forEach(([key, value]) => {
      if (typeof value === 'string' || typeof value === 'number') params.set(key, String(value));
    });
    return params;
  };
}
