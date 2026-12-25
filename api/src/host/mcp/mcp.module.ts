import { Module } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { ManagerModule } from '../../manager/manager.module';
import { McpHttpHandler } from './mcp-http.handler';
import { McpController } from './mcp.controller';
import { McpRateLimiter } from './mcp-rate-limiter';

// Conector de Claude (#214) y su servidor OAuth (#236). Lo usan la Function App del MCP (McpAppModule) y,
// en local, el API (AppModule).
@Module({
  // Caché propia para los límites de pedidos (#292): la Function App del MCP no carga el resto del API
  imports: [ManagerModule, CacheModule.register({ max: 5000 })],
  controllers: [McpController],
  providers: [McpHttpHandler, McpRateLimiter],
  exports: [McpHttpHandler],
})
export class McpModule {}
