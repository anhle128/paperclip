import { Module } from '@nestjs/common';

import { GOAL_REPO } from '../../core/ports/index.js';
import { DrizzleGoalRepository } from '../../infrastructure/database/index.js';
import { GoalsController } from './goals.controller.js';
import { GoalsService } from './goals.service.js';

@Module({
  controllers: [GoalsController],
  providers: [
    GoalsService,
    { provide: GOAL_REPO, useClass: DrizzleGoalRepository },
  ],
})
export class GoalsModule {}
