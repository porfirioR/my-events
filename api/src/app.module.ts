import { ConfigModule } from '@nestjs/config';
import { Module } from '@nestjs/common';
import { UtilityModule } from './utility/utility.module';
import { ControllerModule } from './host/controller.module';
import { McpModule } from './host/mcp/mcp.module';

@Module({
  imports: [
    UtilityModule,
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env'
    }),
    ControllerModule,
    // El MCP en producción corre en su propia Function App; en local se sirve con el API para probarlo.
    // ConfigModule.forRoot (arriba) ya cargó el .env cuando se evalúa esta línea.
    ...(process.env.LOCAL_DEV === 'true' ? [McpModule] : []),
  ],
  controllers: [],
  providers: []
})
export class AppModule {}
