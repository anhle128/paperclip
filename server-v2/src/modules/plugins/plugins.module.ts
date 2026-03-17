import { Module } from '@nestjs/common';

import { PluginsService } from './plugins.service.js';
import { PluginsCrudController } from './plugins-crud.controller.js';
import { PluginsConfigController } from './plugins-config.controller.js';
import { PluginsBridgeController } from './plugins-bridge.controller.js';
import { PluginsJobsWebhooksController } from './plugins-jobs-webhooks.controller.js';

@Module({
  controllers: [
    PluginsCrudController,
    PluginsConfigController,
    PluginsBridgeController,
    PluginsJobsWebhooksController,
  ],
  providers: [PluginsService],
  exports: [PluginsService],
})
export class PluginsModule {}
