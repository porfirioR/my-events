import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { UtilityModule } from './utility/utility.module';
import { McpModule } from './host/mcp/mcp.module';

// Módulo raíz de la Function App del MCP (#214): solo el conector de Claude, sin el resto del API
@Module({
  imports: [
    UtilityModule,
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env'
    }),
    McpModule,
  ],
})
export class McpAppModule {}
