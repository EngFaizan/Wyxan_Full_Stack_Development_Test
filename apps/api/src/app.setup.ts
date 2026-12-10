import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';

/** HTTP setup shared by main.ts and the e2e tests, so tests run the app as it really runs. */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get(ConfigService);
  app.enableCors({ origin: config.get<string>('WEB_ORIGIN', 'http://localhost:3000') });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useBodyParser('json', { limit: '256kb' }); // caps the size of published HTML
}
