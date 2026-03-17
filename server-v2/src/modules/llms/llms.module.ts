import { Module } from '@nestjs/common';

import { LlmsController } from './llms.controller.js';

@Module({
  controllers: [LlmsController],
})
export class LlmsModule {}
