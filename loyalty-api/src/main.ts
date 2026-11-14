import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { modulesForRunMode, parseRunMode } from './run-modes';

async function bootstrap(): Promise<void> {
  const mode = parseRunMode(process.env.RUN_MODE ?? 'api');
  const app = await NestFactory.create(modulesForRunMode(mode));
  app.setGlobalPrefix('v1');

  if (mode === 'api') {
    if (process.env.NODE_ENV !== 'production') {
      const documentConfig = new DocumentBuilder()
        .setTitle('Loyalty API')
        .setVersion('0.1.0')
        .build();
      SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, documentConfig));
    }

    const config = app.get(ConfigService);
    const port = Number(config.get('PORT')) || 3000;
    await app.listen(port);
    console.log(`loyalty-api ${mode} listening on port ${port}`);
    return;
  }

  console.log(`loyalty-api ${mode} started`);
}

bootstrap().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
