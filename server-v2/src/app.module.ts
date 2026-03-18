import { Module } from '@nestjs/common';
import { APP_GUARD, APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';

import { ConfigModule } from './config/index.js';
import { DatabaseModule } from './infrastructure/database/index.js';
import { ActorGuard, HttpExceptionFilter, LoggingInterceptor } from './common/index.js';
import { StorageModule } from './infrastructure/storage/index.js';
import { PluginBridgeModule } from './infrastructure/plugin-bridge/index.js';
import { HeartbeatModule } from './infrastructure/heartbeat/index.js';
import { AuthModule } from './infrastructure/auth/index.js';
import { RealtimeModule } from './infrastructure/realtime/index.js';
import { StartupModule } from './infrastructure/startup/index.js';
import { BackupModule } from './infrastructure/backup/index.js';
import { HealthModule, DashboardModule, SidebarBadgesModule, GoalsModule, ActivityModule, LlmsModule, CompaniesModule, ProjectsModule, CostsModule, SecretsModule, ApprovalsModule, AssetsModule, AgentsModule, IssuesModule, AccessModule, PluginsModule, PluginUiStaticModule } from './modules/index.js';

@Module({
  imports: [ConfigModule, DatabaseModule, AuthModule.register(), StorageModule, PluginBridgeModule, HeartbeatModule, BackupModule, RealtimeModule, StartupModule, HealthModule, DashboardModule, SidebarBadgesModule, GoalsModule, ActivityModule, LlmsModule, CompaniesModule, ProjectsModule, CostsModule, SecretsModule, ApprovalsModule, AssetsModule, AgentsModule, IssuesModule, AccessModule, PluginsModule, PluginUiStaticModule],
  controllers: [],
  providers: [
    { provide: APP_GUARD, useClass: ActorGuard },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: LoggingInterceptor },
  ],
})
export class AppModule {}
