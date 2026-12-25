import { Inject, Injectable } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';

// Límites del conector de Claude (#292), con el mismo patrón que forgot/reset password: un contador en la
// caché de Nest por clave y ventana de tiempo. La caché es de cada instancia: si Azure escala a varias, cada
// una cuenta por su lado (alcanza para frenar abusos; no es un límite exacto).
export interface McpRateLimit {
  max: number;
  windowMs: number;
}

export const MCP_RATE_LIMITS = {
  // Por usuario: una pregunta a Claude suele disparar de 1 a 6 tools
  mcp: { max: 60, windowMs: 60 * 1000 },
  // Por client_id (cada conexión registra el suyo): en claude.ai el que llama es el servidor de Anthropic,
  // así que la IP sería la misma para todos los usuarios
  token: { max: 30, windowMs: 10 * 60 * 1000 },
  // Por IP: registrar un cliente pasa una vez por cada "Agregar conector" o "Authenticate"
  register: { max: 60, windowMs: 60 * 60 * 1000 },
} satisfies Record<string, McpRateLimit>;

export interface McpRateLimitResult {
  allowed: boolean;
  // Segundos hasta que se reinicia la ventana (para el header Retry-After)
  retryAfterSeconds: number;
}

@Injectable()
export class McpRateLimiter {
  constructor(@Inject(CACHE_MANAGER) private readonly cacheManager: Pick<Cache, 'get' | 'set'>) {}

  // Suma un pedido a la clave y dice si todavía entra en el límite
  public hit = async (scope: keyof typeof MCP_RATE_LIMITS, key: string, now: number = Date.now()): Promise<McpRateLimitResult> => {
    const { max, windowMs } = MCP_RATE_LIMITS[scope];
    const window = Math.floor(now / windowMs);
    const cacheKey = `mcp_rate_${scope}_${key}_${window}`;
    const retryAfterSeconds = Math.max(1, Math.ceil(((window + 1) * windowMs - now) / 1000));

    const count: number = (await this.cacheManager.get<number>(cacheKey)) ?? 0;
    if (count >= max) return { allowed: false, retryAfterSeconds };

    await this.cacheManager.set(cacheKey, count + 1, windowMs);
    return { allowed: true, retryAfterSeconds };
  };
}
