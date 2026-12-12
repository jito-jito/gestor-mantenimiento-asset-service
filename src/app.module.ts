import {
  MiddlewareConsumer,
  Module,
  NestModule,
  ValidationPipe,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { AssetsController } from './assets/assets.controller.js';
import { AssetsService } from './assets/assets.service.js';
import { ProblemFilter } from './common/problem.js';
import { RequestIdMiddleware, RolesGuard } from './common/request-context.js';
import { DatabaseModule } from './db/database.module.js';
import { HealthController } from './health/health.controller.js';
import { SparePartsController } from './spare-parts/spare-parts.controller.js';
import { SparePartsService } from './spare-parts/spare-parts.service.js';
import { SitesController } from './sites/sites.controller.js';
import { SitesService } from './sites/sites.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [
    HealthController,
    AssetsController,
    SitesController,
    SparePartsController,
  ],
  providers: [
    AssetsService,
    SitesService,
    SparePartsService,
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: ProblemFilter },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*path');
  }
}
