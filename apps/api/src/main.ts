import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { API_PREFIX, CSRF_HEADER_NAME, REQUEST_ID_HEADER } from '@sanad/shared';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { APP_ENV_TOKEN, type AppEnv } from './modules/config/config.tokens.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const logger = app.get(Logger);
  app.useLogger(logger);

  const env = app.get<AppEnv>(APP_ENV_TOKEN);

  app.setGlobalPrefix(API_PREFIX.replace(/^\//, ''));
  app.enableShutdownHooks();

  app.use(helmet());
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '256kb' }));

  app.use(
    (req: express.Request & { id?: string }, res: express.Response, next: express.NextFunction) => {
      if (req.id) {
        res.setHeader(REQUEST_ID_HEADER, req.id);
      }
      next();
    },
  );

  app.enableCors({
    origin: env.corsOriginsList,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      REQUEST_ID_HEADER,
      CSRF_HEADER_NAME,
      'Idempotency-Key',
    ],
    exposedHeaders: [REQUEST_ID_HEADER],
  });

  if (env.swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('SANAD API')
      .setDescription('Humanitarian Management Platform — Phase 1 Foundation REST API (v1)')
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    document.openapi = '3.1.0';
    SwaggerModule.setup('api/docs', app, document, {
      jsonDocumentUrl: 'api/docs-json',
    });
  }

  await app.listen(env.PORT);
  logger.log(`SANAD API listening on port ${env.PORT} (${API_PREFIX})`);
}

bootstrap().catch((error) => {
  console.error('Fatal startup error:', error instanceof Error ? error.message : error);
  process.exit(1);
});
