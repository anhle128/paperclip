import { Module } from '@nestjs/common';
import { ConfigModule } from './config/index.js';
import { DatabaseModule } from './infrastructure/database/index.js';

@Module({
  imports: [ConfigModule, DatabaseModule],
  controllers: [],
  providers: [],
})
export class AppModule {}
