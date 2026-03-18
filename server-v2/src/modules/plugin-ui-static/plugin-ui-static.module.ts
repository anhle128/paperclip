import { Module } from '@nestjs/common';

import { PluginUiStaticController } from './plugin-ui-static.controller.js';
import { PluginUiStaticService } from './plugin-ui-static.service.js';

@Module({
  controllers: [PluginUiStaticController],
  providers: [PluginUiStaticService],
})
export class PluginUiStaticModule {}
