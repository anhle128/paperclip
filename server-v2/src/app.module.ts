import { Module } from '@nestjs/common';
import { APP_GUARD, APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';

import { ConfigModule } from './config/index.js';
import { DatabaseModule } from './infrastructure/database/index.js';
import { ActorGuard, HttpExceptionFilter, LoggingInterceptor } from './common/index.js';
import { HealthModule, DashboardModule, SidebarBadgesModule, GoalsModule, ActivityModule, LlmsModule, CompaniesModule, ProjectsModule, CostsModule, SecretsModule, ApprovalsModule } from './modules/index.js';

@Module({
  imports: [ConfigModule, DatabaseModule, HealthModule, DashboardModule, SidebarBadgesModule, GoalsModule, ActivityModule, LlmsModule, CompaniesModule, ProjectsModule, CostsModule, SecretsModule, ApprovalsModule],
  controllers: [],
  providers: [
    { provide: APP_GUARD, useClass: ActorGuard },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: LoggingInterceptor },
  ],
})
export class AppModule {}
