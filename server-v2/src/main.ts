import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { type INestApplication } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';

import { AppModule } from './app.module.js';
import { APP_CONFIG, type Config } from './config/index.js';

async function bootstrap() {
  const app: INestApplication = await NestFactory.create(AppModule);
  app.useWebSocketAdapter(new WsAdapter(app));
  app.setGlobalPrefix('api', {
    exclude: ['llms/(.*)'],
  });

  // Enable graceful shutdown hooks (SIGINT, SIGTERM).
  // This triggers onModuleDestroy() on all modules — including
  // EmbeddedPostgresService (stops embedded PG) and HeartbeatService (clears interval).
  app.enableShutdownHooks();

  const config = app.get<Config>(APP_CONFIG);
  const port = config.port;

  await app.listen(port);
}

bootstrap().catch((err) => {
  console.error('server-v2 failed to start', err);
  process.exit(1);
});
