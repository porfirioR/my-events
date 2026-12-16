import { Module } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ManagerModule } from '../../manager/manager.module';
import { McpAuthService } from './mcp-auth.service';
import { McpHttpHandler } from './mcp-http.handler';
import { McpController } from './mcp.controller';

// Conector de Claude (#214). Lo usan la Function App del MCP (McpAppModule) y, en local, el API (AppModule).
@Module({
  imports: [ManagerModule],
  controllers: [McpController],
  providers: [JwtService, McpAuthService, McpHttpHandler],
  exports: [McpHttpHandler],
})
export class McpModule {}
