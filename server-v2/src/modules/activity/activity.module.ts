import { Module } from '@nestjs/common';

import { ACTIVITY_REPO, ISSUE_REPO } from '../../core/ports/index.js';
import { DrizzleActivityRepository } from '../../infrastructure/database/drizzle-activity.repository.js';
import { DrizzleIssueRepository } from '../../infrastructure/database/drizzle-issue.repository.js';
import { ActivityController } from './activity.controller.js';
import { ActivityService } from './activity.service.js';

@Module({
  controllers: [ActivityController],
  providers: [
    ActivityService,
    { provide: ACTIVITY_REPO, useClass: DrizzleActivityRepository },
    { provide: ISSUE_REPO, useClass: DrizzleIssueRepository },
  ],
})
export class ActivityModule {}
