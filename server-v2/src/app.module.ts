import { Module } from '@nestjs/common';
import { DatabaseModule } from './infrastructure/database/index.js';

@Module({
  imports: [DatabaseModule],
  controllers: [],
  providers: [],
})
export class AppModule {}
