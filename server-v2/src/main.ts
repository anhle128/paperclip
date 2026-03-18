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

  const config = app.get<Config>(APP_CONFIG);
  const port = config.port;

  await app.listen(port);
  console.log(`server-v2 listening on http://localhost:${port}`);
}

bootstrap();
