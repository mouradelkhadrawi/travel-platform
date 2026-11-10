import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { join } from 'path';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { ACCESS_COOKIE } from './auth/cookie.util';

async function bootstrap() {
  // rawBody is needed so the Stripe webhook can verify its signature (PAY-01)
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  const config = app.get(ConfigService);

  app.setGlobalPrefix('api');
  // GEN-08: uploaded images are served by URL, e.g. http://localhost:3000/uploads/airlines/<file>.png
  app.useStaticAssets(join(process.cwd(), process.env.UPLOAD_DIR ?? 'uploads'), { prefix: '/uploads' });
  app.use(cookieParser());
  app.enableCors({ origin: config.get('frontendUrl'), credentials: true }); // credentials -> cookies cross-origin

  // Server-side validation for every request body / query (GEN).
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // strip unknown fields
      forbidNonWhitelisted: true, // ...and reject requests that send them
      transform: true, // turn query strings into numbers/dates per DTO types
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  const swagger = new DocumentBuilder()
    .setTitle('Travel Planning & Booking Platform API')
    .setDescription(
      'Software Project I - Winter 2026.\n\n' +
        '**How to authenticate in Swagger:** call `POST /api/auth/login`. The server sets httpOnly ' +
        '`access_token` (15 min) and `refresh_token` cookies; the browser sends them automatically. ' +
        'When you get 401 "Access token expired", call `POST /api/auth/refresh`. ' +
        'Sessions end after 30 minutes without requests.\n\n' +
        'Endpoint summaries start with their requirement ID (ACC-01, FLT-11, ...). ' +
        'Endpoints answering **501** are not implemented yet.',
    )
    .setVersion('0.1')
    .addCookieAuth(ACCESS_COOKIE)
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, swagger), {
    swaggerOptions: { withCredentials: true, persistAuthorization: true, tagsSorter: 'alpha' },
  });

  const port = config.get<number>('port')!;
  await app.listen(port);
  console.log(`API:     http://localhost:${port}/api`);
  console.log(`Swagger: http://localhost:${port}/api/docs`);
}
bootstrap();
