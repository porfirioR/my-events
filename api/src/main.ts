import { NestFactory } from '@nestjs/core'
import { ConfigService } from '@nestjs/config'
import { Logger, RequestMethod } from '@nestjs/common'
import { AppModule } from './app.module'
import { LOCAL_DEV, SPA_URL, SPA_URL2 } from './utility/constants'

async function bootstrap() {
  const app = await NestFactory.create(AppModule)
  const configService = app.get(ConfigService);
  const logger = new Logger('NestApplication');

  // Debug: Verificar que las variables se están cargando
  logger.log(`🔍 Environment variables:`);
  logger.log(`   SPA_URL: ${configService.get(SPA_URL)}`);
  logger.log(`   SPA_URL2: ${configService.get(SPA_URL2)}`);
  logger.log(`   LOCAL_DEV: ${configService.get(LOCAL_DEV)}`);

  const isLocalDev: boolean = configService.get<boolean>(LOCAL_DEV) || false;

  // La metadata OAuth del conector de Claude (#236) va en la raíz: los clientes la buscan en /.well-known/...
  app.setGlobalPrefix('api', {
    exclude: [
      { path: '.well-known/oauth-protected-resource', method: RequestMethod.ALL },
      { path: '.well-known/oauth-authorization-server', method: RequestMethod.ALL },
    ],
  })
  app.enableCors({
    origin: [
      configService.get<string>(SPA_URL),
      configService.get<string>(SPA_URL2),
      // En local se acepta cualquier puerto de localhost (ng serve en 4300, 4200, etc.).
      // LOCAL_DEV llega como string desde el .env: se compara con 'true'
      ...(String(configService.get(LOCAL_DEV)) === 'true' ? [/^http:\/\/localhost:\d+$/] : []),
    ]
  })
  const port = configService.get<number>('PORT') || 3000;

  if (isLocalDev) {
    await app.listen(port, () => {
      logger.log(`🚀 Server started in development mode`);
      logger.log(`🔗 URL: http://localhost:${port}`);
    })
  } else {
    await app.listen(port, () => {
      logger.log(`🚀 Server started in production mode`);
      logger.log(`🔗 Port: ${port}`);
    })
  }
}
bootstrap()